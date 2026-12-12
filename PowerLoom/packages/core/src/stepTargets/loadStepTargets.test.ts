import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentConfigStore, AgentDefinition } from "@agenttools/config";
import { pbiRepo, repo, workItem, type PowerLoomDb } from "@powerloom/db";
import type { ItemDetail } from "../models/ItemDetail";
import type { HumanStepTarget } from "../models/HumanStepTarget";
import type { StepTargetSources } from "../models/StepTargetSources";
import type { StepTargetView } from "../models/StepTargetView";
import { loadStepTargets } from "./loadStepTargets";

type Rows = Map<object, unknown[]>;

// A database that answers each select by the table it reads, and counts the selects per table.
function fakeDb(rows: Rows, reads: Map<object, number> = new Map()): PowerLoomDb {
  const select = () => ({
    from: (table: object) => {
      reads.set(table, (reads.get(table) ?? 0) + 1);

      const chain: Record<string, unknown> = { then: (resolve: (value: unknown[]) => void) => resolve(rows.get(table) ?? []) };

      for (const method of ["where", "innerJoin", "orderBy", "limit"]) {
        chain[method] = () => chain;
      }

      return chain;
    },
  });

  return { select } as unknown as PowerLoomDb;
}

const REFINEMENT = {
  id: "better-refinement",
  label: "Better Refinement",
  options: { maxTasksPerPbi: 15 },
  optionSpecs: [{ key: "maxTasksPerPbi", label: "Agent tasks per PBI", description: "", min: 1, max: 100 }],
  budgets: { perRunUsd: 5, dailyUsd: 20 },
} as unknown as AgentDefinition;

const agents = { get: async (id: string) => (id === REFINEMENT.id ? REFINEMENT : undefined) } as unknown as AgentConfigStore;

function pbiRows(): Rows {
  return new Map<object, unknown[]>([
    [workItem, [{ adoId: 39657, skills: [{ name: "pvs-code-rules", reason: "C#", by: "agent" }], workBranch: "feature/39657-x", workBaseBranch: null, parentId: null }]],
    [pbiRepo, [{ name: "Api", source: "user-confirmed", questionId: null, excluded: false }, { name: "Web", source: "user-confirmed", questionId: null, excluded: false }]],
    [repo, [{ name: "Api" }, { name: "MobileApi" }, { name: "Web" }]],
  ]);
}

function task(...targets: (HumanStepTarget | null)[]): ItemDetail["item"] {
  const steps = targets.map((target) => ({ action: "Do it", source: target ? "powerloom" : "portal", resource: "x", query: null, timeRange: null, reportBack: "done", target }));

  return { id: "HT-1", vault: "work", kind: "human", assignee: "human", status: "open", data: { why: "w", solves: "s", steps } } as unknown as ItemDetail["item"];
}

const ADD_MOBILE: HumanStepTarget = { setting: "pbi.repos", adoId: 39657, add: ["MobileApi"], remove: [] };
const RAISE_CAP: HumanStepTarget = { setting: "agent.option", agentId: "better-refinement", key: "maxTasksPerPbi", value: 25 };

const load = (item: ItemDetail["item"], sources: StepTargetSources = { agents }, rows: Rows = pbiRows()) => loadStepTargets(fakeDb(rows), sources, item);

describe("loadStepTargets", () => {
  it("starts the FX-286 task's controls from the current repos and option, with the proposed values", async () => {
    const [repos, option] = await load(task(ADD_MOBILE, RAISE_CAP));

    assert.deepEqual(repos, { setting: "pbi.repos", stepIndex: 0, adoId: 39657, current: [{ name: "Api", source: "user-confirmed", questionId: null }, { name: "Web", source: "user-confirmed", questionId: null }], proposed: ["Api", "Web", "MobileApi"], catalog: ["Api", "MobileApi", "Web"] });
    assert.deepEqual(option, { setting: "agent.option", stepIndex: 1, agentId: "better-refinement", agentLabel: "Better Refinement", key: "maxTasksPerPbi", label: "Agent tasks per PBI", min: 1, max: 100, step: 1, choices: null, current: 15, proposed: 25 });
  });

  it("gives a step without a target no view", async () => {
    assert.deepEqual(await load(task(null, RAISE_CAP)).then((views) => views[0]), null);
  });

  it("reads a PBI and an agent once however many steps name them", async () => {
    const reads = new Map<object, number>();
    const branch: HumanStepTarget = { setting: "pbi.branch", adoId: 39657, branch: "feature/39657-y", base: null };

    await loadStepTargets(fakeDb(pbiRows(), reads), { agents }, task(ADD_MOBILE, branch, RAISE_CAP, { ...RAISE_CAP, value: 30 }));

    assert.equal(reads.get(workItem), 1);
  });

  it("marks a PBI the vault does not have unavailable", async () => {
    const [view] = await load(task(ADD_MOBILE), { agents }, new Map());

    assert.deepEqual(view, { setting: "unavailable", stepIndex: 0, reason: "PBI-39657 is not in this vault." });
  });

  it("marks an unknown agent, an unknown option and a missing agent store unavailable", async () => {
    const [missingAgent] = await load(task({ ...RAISE_CAP, agentId: "gone" }));
    const [missingOption] = await load(task({ ...RAISE_CAP, key: "nope" }));
    const [noStore] = await load(task(RAISE_CAP), {});

    assert.deepEqual([missingAgent, missingOption, noStore].map((view) => (view as { reason: string }).reason), ["Agent gone not found.", "Better Refinement has no option nope.", "Agent settings can't be changed from here."]);
  });

  it("starts the skills from the saved ones, minus the removed, plus the added", async () => {
    const skills: HumanStepTarget = { setting: "pbi.skills", adoId: 39657, add: [{ name: "db-migration-scripts", reason: "schema" }], remove: ["pvs-code-rules"] };
    const catalog = async () => [{ name: "db-migration-scripts", description: "d", folder: "/skills" }, { name: "powerloom-x", description: "d", folder: "/skills" }];
    const [view] = await load(task(skills), { agents, skillCatalog: catalog });

    assert.deepEqual(view, { setting: "pbi.skills", stepIndex: 0, adoId: 39657, current: [{ name: "pvs-code-rules", reason: "C#", by: "agent" }], proposed: [{ name: "db-migration-scripts", reason: "schema", by: "user" }], catalog: [{ name: "db-migration-scripts", description: "d", folder: "/skills" }] });
  });

  it("starts the branch and the budgets from what is saved, keeping what the step leaves out", async () => {
    const branch: HumanStepTarget = { setting: "pbi.branch", adoId: 39657, branch: "feature/39657-y", base: null };
    const budget: HumanStepTarget = { setting: "agent.budget", agentId: "better-refinement", perRunUsd: 8, dailyUsd: null };
    const views = await load(task(branch, budget));

    assert.deepEqual(views[0], { setting: "pbi.branch", stepIndex: 0, adoId: 39657, isChild: false, current: { branch: "feature/39657-x", base: "" }, proposed: { branch: "feature/39657-y", base: "" } } satisfies StepTargetView);
    assert.deepEqual(views[1], { setting: "agent.budget", stepIndex: 1, agentId: "better-refinement", agentLabel: "Better Refinement", current: { perRunUsd: 5, dailyUsd: 20 }, proposed: { perRunUsd: 8, dailyUsd: null } } satisfies StepTargetView);
  });

  it("gives a page step the agent's name for its link", async () => {
    const [view] = await load(task({ setting: "page", page: "agent-config", agentId: "better-refinement" }));

    assert.deepEqual(view, { setting: "page", stepIndex: 0, page: "agent-config", agentId: "better-refinement", agentLabel: "Better Refinement", adoId: undefined });
  });
});
