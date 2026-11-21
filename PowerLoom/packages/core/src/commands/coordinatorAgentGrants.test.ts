import assert from "node:assert/strict";
import { it } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import { newAgentTemplate } from "../agents/newAgentTemplate";
import type { CommandContext } from "../models/CommandContext";
import { createAgentCommand, prepareAgentCreation } from "./createAgentCommand";
import { updateAgentCommand } from "./updateAgentCommand";

// The Config grant of execution_budget (the agents package's coordinatorTools integration): shared by every agent, no owner.
const COORDINATOR_TOOLS = "coordinatorTools";

// A system agent shipped in code: a new agent's template takes the switches every agent shares from it.
function shippedAgent(): AgentDefinition {
  return {
    id: "research", label: "Research", description: "", enabled: true, schedule: null, origin: "builtin",
    model: { provider: "claude", model: "sonnet" }, limits: { maxTurns: 10, timeoutMinutes: 1 }, budgets: { perRunUsd: 1, dailyUsd: 1 },
    capabilities: { webAccess: false, integrations: { readRepos: true } }, skills: [], options: {}, canAssign: [], handles: ["research"], waitFor: [], optionSpecs: [],
    integrationSpecs: [{ key: "readRepos", label: "Read repos", description: "" }, { key: COORDINATOR_TOOLS, label: "Coordinator tools", description: "Reads the budget its run works within" }],
  };
}

// An in-memory agent store holding the shipped agent, and the prompt history agent.create writes through.
function storeContext(): CommandContext {
  const definitions = new Map<string, AgentDefinition>([["research", shippedAgent()]]);
  const history = new Map<number, string>();
  const latest = async () => [...history].map(([version, text]) => ({ version, text })).sort((a, b) => b.version - a.version).slice(0, 1);
  const agents = {
    list: async () => [...definitions.values()].map((agent) => structuredClone(agent)),
    get: async (id: string) => structuredClone(definitions.get(id) ?? null),
    save: async (agent: AgentDefinition) => { definitions.set(agent.id, structuredClone(agent)); },
  };
  const powerloom = {
    addPromptVersion: async (_agentId: string, version: number, text: string) => {
      if (history.has(version)) return { ok: false, error: "Version already exists" };
      history.set(version, text);
      return { ok: true, value: version };
    },
  };
  const db = { select: () => ({ from: () => ({ where: () => ({ orderBy: () => ({ limit: latest }) }) }) }) };

  return { agents, powerloom, db, skills: { names: async () => [] } } as unknown as CommandContext;
}

for (const granted of [true, false]) it(`creates a new agent with Coordinator tools ${granted ? "on" : "off"}, which a reload keeps and an update switches over`, async () => {
  const context = storeContext();
  const input = createAgentCommand.input.parse({ id: "coordinator-one", label: "Coordinator", prompt: "Coordinate the workers of a task within its budget.", handles: ["research"], grants: granted ? [COORDINATOR_TOOLS] : [] });
  const template = await newAgentTemplate(context.agents!, input.id);
  const prepared = await prepareAgentCreation(context, input);

  const created = await createAgentCommand.run(context, input);
  const reloaded = await context.agents!.get(input.id);

  const switched = await updateAgentCommand.run(context, { id: input.id, grants: granted ? [] : [COORDINATOR_TOOLS] });
  const updated = await context.agents!.get(input.id);

  assert.equal(template.capabilities.integrations[COORDINATOR_TOOLS], false);
  assert.ok(prepared.ok);
  assert.equal(prepared.value.capabilities.integrations[COORDINATOR_TOOLS], granted);
  assert.ok(created.ok);
  assert.equal(reloaded?.capabilities.integrations[COORDINATOR_TOOLS], granted);
  assert.deepEqual([reloaded?.skills, reloaded?.canStartAgents ?? []], [[], []]);
  assert.ok(switched.ok);
  assert.equal(updated?.capabilities.integrations[COORDINATOR_TOOLS], !granted);
});
