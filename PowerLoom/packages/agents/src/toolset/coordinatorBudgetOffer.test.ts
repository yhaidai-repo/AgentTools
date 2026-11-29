import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import type { AgentEvent, ToolDefinition } from "@agenttools/runtime";
import type { localItem } from "@powerloom/db";
import { AGENT_DEFAULTS } from "../agentDefaults";
import type { AgentRunSession } from "../AgentRunSession";
import { DuplicateGuard } from "../DuplicateGuard";
import type { TaskContext } from "../models/TaskContext";
import { noRepos } from "../repos/openRepos";
import { AgentToolset } from "./AgentToolset";
import { ONLY_GRANTED_INTEGRATION } from "./onlyGranted";

type ItemRow = typeof localItem.$inferSelect;

/** The Config key of Coordinator tools, as an agent definition stores it. */
const COORDINATOR_TOOLS = "coordinatorTools";
const SLOTS = { maxParallelRuns: 4, runningTasks: 1, sessionRuns: 1, freeSlots: 2, maintenance: false };
/** The usage store's spend since the budget day began: 3 under the agent's own labels, 7 under everyone's. */
const USAGE_STORE = { costSince: async (...args: unknown[]) => (JSON.stringify(args).includes("\"agent\"") ? 3 : 7) };

function plannerWith(integrations: Record<string, boolean>): AgentDefinition {
  const planning = AGENT_DEFAULTS.find((agent) => agent.id === "planning")!;

  return { ...planning, budgets: { ...planning.budgets, dailyUsd: 20 }, capabilities: { ...planning.capabilities, integrations: { ...planning.capabilities.integrations, ...integrations } } };
}

// A worker's run in an agent session: held to the session's turns and budget instead of its agent's, on a runner that lends
// slots and tells its parallel slots, with two tool calls made before its tools. The daily budgets are the real guard's.
async function workerRun(agent: AgentDefinition, docsRoot: string) {
  const deps = { docsRoot, vaultRoot: docsRoot, db: {}, captureRules: null, usageStore: USAGE_STORE, agentSessionSlots: { takeSlot: async () => null, status: async () => SLOTS } };
  const context = { agent, deps, skills: { skills: [] }, global: { dailyBudgetUsd: 50 } } as unknown as TaskContext;
  const task = { id: "DT-1", kind: "planning", vault: "work", pbiId: null, data: null } as unknown as ItemRow;
  const session = { runId: 1, spentUsd: 0 };
  const toolset = await AgentToolset.open(context, session as unknown as AgentRunSession, task, { repos: noRepos(), guard: DuplicateGuard.none(), depth: 1, writers: [], isAgentSession: true, runLimits: { maxTurns: 12, budgetUsd: 4 } });

  toolset.observe(toolCall());
  toolset.observe(toolCall());

  return { toolset, session, tools: toolset.tools("first message") };
}

function toolCall(): AgentEvent {
  return { type: "tool_call", runId: 1 } as unknown as AgentEvent;
}

/** The tool's answer, without the use note every result of a run ends with. */
async function reportOf(tool: ToolDefinition<any>): Promise<unknown> {
  const { text } = (await tool.handler({})) as { text: string };

  return JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
}

const GRANT_CASES = [
  { grant: true, skills: [], canStartAgents: [] },
  { grant: true, skills: ["powerloom-coordination"], canStartAgents: [] },
  { grant: true, skills: [], canStartAgents: ["research"] },
  { grant: true, skills: ["powerloom-coordination"], canStartAgents: ["research"] },
  { grant: false, skills: [], canStartAgents: [] },
  { grant: false, skills: ["powerloom-coordination"], canStartAgents: [] },
  { grant: false, skills: [], canStartAgents: ["research"] },
  { grant: false, skills: ["powerloom-coordination"], canStartAgents: ["research"] },
  { grant: undefined, skills: ["powerloom-coordination"], canStartAgents: ["research"] },
];

describe("execution_budget in a run's tools", () => {
  for (const [index, row] of GRANT_CASES.entries()) {
    it(`keeps tool, skill and session access independent (combination ${index + 1})`, async (t) => {
      const root = await mkdtemp(join(tmpdir(), "coordinator-matrix-"));

      t.after(() => rm(root, { recursive: true, force: true }));

      const integrations: Record<string, boolean> = row.grant === undefined ? {} : { [COORDINATOR_TOOLS]: row.grant };
      const agent = { ...plannerWith(integrations), skills: row.skills, canStartAgents: row.canStartAgents };
      const { toolset, tools } = await workerRun(agent, root);

      assert.equal(toolset.offered.some((offer) => offer.name === "execution_budget"), row.grant === true);
      assert.equal(tools.find((tool) => tool.name === "execution_budget") !== undefined, row.grant === true);
      assert.deepEqual(agent.skills, row.skills);
      assert.deepEqual(agent.canStartAgents, row.canStartAgents);
    });
  }

  for (const grant of [true, false]) {
    it(`keeps the Coordinator tools grant ${grant ? "available" : "unavailable"} with Only granted tools`, async (t) => {
      const root = await mkdtemp(join(tmpdir(), "coordinator-only-granted-"));

      t.after(() => rm(root, { recursive: true, force: true }));

      const { toolset, tools } = await workerRun(plannerWith({ [COORDINATOR_TOOLS]: grant, [ONLY_GRANTED_INTEGRATION]: true }), root);

      assert.equal(toolset.offered.some((offer) => offer.name === "execution_budget"), grant);
      assert.equal(tools.find((tool) => tool.name === "execution_budget") !== undefined, grant);
    });
  }

  it("gives a granted worker run the real execution_budget: its effective run limits, its daily budgets and the runner's slots", async (t) => {
    const root = await mkdtemp(join(tmpdir(), "coordinator-toolset-"));
    t.after(() => rm(root, { recursive: true, force: true }));

    const { toolset, session, tools } = await workerRun(plannerWith({ [COORDINATOR_TOOLS]: true }), root);
    const tool = tools.find((candidate) => candidate.name === "execution_budget");

    assert.ok(tool, "a run whose Config grants Coordinator tools is given execution_budget");

    session.spentUsd = 1.25;

    assert.deepEqual(await reportOf(tool), {
      run: { approximateTurns: 2, maxTurns: 12, subAgentTurns: 0, subAgentMaxTurns: 200, spentUsd: 1.25, budgetUsd: 4, remainingUsd: 2.75 },
      daily: [
        { scope: "agent", spentUsd: 3, reservedUsd: 0, limitUsd: 20, remainingUsd: 17 },
        { scope: "shared", spentUsd: 7, reservedUsd: 0, limitUsd: 50, remainingUsd: 43 },
      ],
      slots: { known: true, ...SLOTS },
    });
    assert.deepEqual(toolset.offered.filter((offer) => offer.name === "execution_budget").map((offer) => [offer.source, offer.annotations]), [["Coordinator tools", { readOnly: true, destructive: false }]]);
  });

  it("is neither offered nor callable when the grant is off or missing", async (t) => {
    const root = await mkdtemp(join(tmpdir(), "coordinator-toolset-"));
    t.after(() => rm(root, { recursive: true, force: true }));

    for (const agent of [plannerWith({ [COORDINATOR_TOOLS]: false }), plannerWith({})]) {
      const { toolset, tools } = await workerRun(agent, root);

      assert.equal(tools.some((tool) => tool.name === "execution_budget"), false);
      assert.equal(toolset.offered.some((offer) => offer.name === "execution_budget"), false);
    }
  });

  it("stays with a granted agent on Only granted tools, as a grant of its own", async (t) => {
    const root = await mkdtemp(join(tmpdir(), "coordinator-toolset-"));
    t.after(() => rm(root, { recursive: true, force: true }));

    const { tools } = await workerRun(plannerWith({ [COORDINATOR_TOOLS]: true, [ONLY_GRANTED_INTEGRATION]: true }), root);

    assert.ok(tools.some((tool) => tool.name === "execution_budget"));
  });
});
