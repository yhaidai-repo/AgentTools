import assert from "node:assert/strict";
import { it } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import type { ActionContext } from "../models/ActionContext";
import { updateAgentAction } from "./updateAgentAction";

function fixture(capabilities: AgentDefinition["capabilities"] = { webAccess: false, integrations: {} }, extra: Partial<AgentDefinition> = {}) {
  let definition: AgentDefinition = {
    id: "review-repair-test", label: "Test", description: "", enabled: true, schedule: null,
    model: { provider: "claude", model: "sonnet" }, limits: { maxTurns: 10, timeoutMinutes: 1 }, budgets: { perRunUsd: 1, dailyUsd: 1 },
    capabilities, skills: [], options: {}, canAssign: [], handles: ["research"], waitFor: [], optionSpecs: [], integrationSpecs: [{ key: "readRepos", label: "Read repos", description: "" }], prompt: "v1", promptVersion: 1,
    ...extra,
  };
  const history = new Map<number, { version: number; text: string }>([[1, { version: 1, text: "v1" }]]);
  let failSave = false;
  const save = async (next: AgentDefinition) => { if (failSave) { failSave = false; throw new Error("transient definition save failure"); } definition = structuredClone(next); };
  const context = {
    skills: { names: async () => [] },
    agents: {
      get: async () => structuredClone(definition), list: async () => [structuredClone(definition)], save,
      saveIfUnchanged: async (current: AgentDefinition, next: AgentDefinition) => {
        if (JSON.stringify(current) !== JSON.stringify(definition)) return false;
        await save(next);
        return true;
      },
    },
    powerloom: {
      addPromptVersion: async (_agentId: string, version: number, text: string) => {
        if (history.has(version)) return { ok: false, error: "Version already exists" };
        history.set(version, { version, text });
        return { ok: true, value: version };
      },
    },
    db: {
      select: () => ({ from: () => ({ where: () => ({ orderBy: () => ({ limit: async () => [...history.values()].sort((a, b) => b.version - a.version).slice(0, 1) }) }) }) }),
      insert: () => { throw new Error("Prompt history must be written through the API"); },
    },
  } as unknown as ActionContext;
  return { context, history, definition: () => definition, secondContext: () => ({ ...context, agents: { ...context.agents! } }), failNextSave: () => { failSave = true; } };
}

it("S3-04 recovers from a history insert followed by a failed definition save", async () => {
  const f = fixture();
  f.failNextSave();
  await assert.rejects(updateAgentAction.run(f.context, { id: "review-repair-test", prompt: "new prompt" }), /transient/);
  assert.equal(f.definition().promptVersion, 1);
  const result = await updateAgentAction.run(f.context, { id: "review-repair-test", prompt: "new prompt" });
  assert.ok(result.ok);
  assert.equal(result.value.promptVersion, 2);
  assert.equal(f.history.size, 2);
});

it("an API refusal preserves the agent definition and prompt history", async () => {
  const f = fixture();
  f.context.powerloom.addPromptVersion = async () => ({ ok: false, error: "PowerLoom is unavailable" });
  const result = await updateAgentAction.run(f.context, { id: "review-repair-test", prompt: "new prompt" });
  assert.deepEqual(result, { ok: false, error: "PowerLoom is unavailable" });
  assert.equal(f.definition().prompt, "v1");
  assert.equal(f.history.size, 1);
});

it("S3-04 concurrent different prompt edits reserve distinct history versions", async () => {
  const f = fixture();
  const results = await Promise.all([f.context, f.secondContext()].map((context, i) => updateAgentAction.run(context, { id: "review-repair-test", prompt: i === 0 ? "first edit" : "second edit" })));
  assert.ok(results.every((result) => result.ok));
  assert.deepEqual([...new Set([...f.history.values()].map((row) => row.text))].sort(), ["first edit", "second edit", "v1"]);
  assert.equal(f.history.get(f.definition().promptVersion!)?.text, f.definition().prompt);
});

it("S3-04 a delayed label edit cannot undo another process's prompt edit", async () => {
  const f = fixture();
  const second = f.secondContext();
  let enter!: () => void;
  let release!: () => void;
  const entered = new Promise<void>((resolve) => { enter = resolve; });
  const proceed = new Promise<void>((resolve) => { release = resolve; });
  const save = f.context.agents!.saveIfUnchanged!;
  f.context.agents!.saveIfUnchanged = async (current, next) => {
    if (current.promptVersion === 1) { enter(); await proceed; }
    return save(current, next);
  };
  const label = updateAgentAction.run(f.context, { id: "review-repair-test", label: "New label" });
  try {
    await entered;
    assert.ok((await updateAgentAction.run(second, { id: "review-repair-test", prompt: "new prompt" })).ok);
  } finally { release(); }
  assert.ok((await label).ok);
  assert.equal(f.definition().label, "New label");
  assert.equal(f.definition().prompt, "new prompt");
  assert.equal(f.definition().promptVersion, 2);
});

it("a save keeps the code-tool capabilities the form does not show and still changes web access and integrations", async () => {
  const f = fixture({ webAccess: false, integrations: { readRepos: false }, readCode: true, editCode: true, shell: true, subAgents: true });

  const result = await updateAgentAction.run(f.context, { id: "review-repair-test", webAccess: true, grants: ["readRepos"] });

  assert.ok(result.ok);
  assert.deepEqual(f.definition().capabilities, { webAccess: true, integrations: { readRepos: true }, readCode: true, editCode: true, shell: true, subAgents: true });
});

it("chooses an agent's colour and puts it back to Auto with null", async () => {
  const f = fixture();

  assert.ok((await updateAgentAction.run(f.context, { id: "review-repair-test", color: "#12ab34" })).ok);
  assert.equal(f.definition().color, "#12ab34");

  assert.ok((await updateAgentAction.run(f.context, { id: "review-repair-test", color: null })).ok);
  assert.equal("color" in JSON.parse(JSON.stringify(f.definition())), false);
});

it("keeps the chosen colour through an edit that does not name it", async () => {
  const f = fixture();

  await updateAgentAction.run(f.context, { id: "review-repair-test", color: "#12ab34" });
  const result = await updateAgentAction.run(f.context, { id: "review-repair-test", label: "Renamed" });

  assert.ok(result.ok);
  assert.equal(f.definition().color, "#12ab34");
});

it("refuses a colour that is not #rrggbb and leaves the agent as it was", async () => {
  const f = fixture();
  const parsed = updateAgentAction.input.safeParse({ id: "review-repair-test", color: "red" });

  assert.equal(parsed.success, false);
  assert.equal((await updateAgentAction.run(f.context, { id: "review-repair-test", color: "red" })).ok, false);
  assert.equal(f.definition().color, undefined);
});

const COORDINATOR_SPECS = [{ key: "readRepos", label: "Read repos", description: "" }, { key: "coordinatorTools", label: "Coordinator tools", description: "" }];
const EDITS = {
  grant: { id: "review-repair-test", grants: ["readRepos", "coordinatorTools"] },
  label: { id: "review-repair-test", label: "New label" },
};

// An agent offered Coordinator tools, with a skill and an agent it may start: the grant is a switch apart from both.
function coordinatorFixture(coordinatorTools: boolean) {
  const f = fixture({ webAccess: false, integrations: { readRepos: true, coordinatorTools } }, { integrationSpecs: COORDINATOR_SPECS, skills: ["coordinator-notes"], canStartAgents: ["worker"] });
  const list = f.context.agents!.list;

  f.context.skills.names = async () => ["coordinator-notes"];
  f.context.agents!.list = async () => [...await list(), { ...f.definition(), id: "worker" }];

  return f;
}

// Every save of the fixture's first context waits until released: that process keeps the agent it read while another saves.
function holdSaves(f: ReturnType<typeof fixture>) {
  let enter!: () => void;
  let release!: () => void;
  const entered = new Promise<void>((resolve) => { enter = resolve; });
  const released = new Promise<void>((resolve) => { release = resolve; });
  const save = f.context.agents!.saveIfUnchanged!;

  f.context.agents!.saveIfUnchanged = async (current, next) => {
    enter();
    await released;
    return save(current, next);
  };

  return { entered, release };
}

it("keeps Coordinator tools through an update that names no grants, and the skills and startable agents through one that does", async () => {
  const f = coordinatorFixture(true);

  assert.ok((await updateAgentAction.run(f.context, { id: "review-repair-test", label: "Renamed" })).ok);
  const kept = f.definition().capabilities.integrations;
  assert.ok((await updateAgentAction.run(f.context, { id: "review-repair-test", grants: ["readRepos"] })).ok);

  assert.deepEqual(kept, { readRepos: true, coordinatorTools: true });
  assert.deepEqual(f.definition().capabilities.integrations, { readRepos: true, coordinatorTools: false });
  assert.deepEqual([f.definition().skills, f.definition().canStartAgents], [["coordinator-notes"], ["worker"]]);
});

it("saves the same grants again without changing the agent or its prompt history", async () => {
  const f = coordinatorFixture(false);
  const saved: AgentDefinition[] = [];

  for (const grants of [["coordinatorTools"], ["coordinatorTools"], [], []]) {
    assert.ok((await updateAgentAction.run(f.context, { id: "review-repair-test", grants })).ok);
    saved.push(f.definition());
  }

  assert.deepEqual([saved[0]!.capabilities.integrations.coordinatorTools, saved[2]!.capabilities.integrations.coordinatorTools], [true, false]);
  assert.deepEqual(saved[1], saved[0]);
  assert.deepEqual(saved[3], saved[2]);
  assert.equal(f.history.size, 1);
});

for (const [delayed, concurrent] of [["grant", "label"], ["label", "grant"]] as const) it(`a delayed ${delayed} edit keeps the ${concurrent} edit another process saved meanwhile`, async () => {
  const f = coordinatorFixture(false);
  const second = f.secondContext();
  const held = holdSaves(f);
  const first = updateAgentAction.run(f.context, EDITS[delayed]);

  try {
    await held.entered;
    assert.ok((await updateAgentAction.run(second, EDITS[concurrent])).ok);
  } finally {
    held.release();
  }

  assert.ok((await first).ok);
  assert.equal(f.definition().label, "New label");
  assert.equal(f.definition().capabilities.integrations.coordinatorTools, true);
});

it("a save never changes the other vaults setting, which no input of agent.update carries", async () => {
  const vaultAccess = { "work-projects": ["personal-projects"] };
  const f = fixture({ webAccess: false, integrations: { readRepos: false }, vaultAccess });

  const result = await updateAgentAction.run(f.context, { id: "review-repair-test", webAccess: true, grants: ["readRepos"], label: "Renamed" });

  assert.ok(result.ok);
  assert.deepEqual(f.definition().capabilities.vaultAccess, vaultAccess);
  assert.equal(Object.keys((updateAgentAction.input as unknown as { shape: Record<string, unknown> }).shape).includes("vaultAccess"), false);
});
