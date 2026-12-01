import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import { refinementOutputs, withTaskIds } from "../betterRefinement/commitBetterRefinement";
import { commitResearchResult } from "../betterResearch/commitBetterResearch";
import { insertFindings } from "../findings";
import { askUserForGitIdentity } from "../gitIdentity/askUserForGitIdentity";
import { askedDependencyOutputs, checkDependencies, commitCreatedTasks, createdTaskOutputs } from "../taskCreation/commitCreatedTasks";
import type { CreatedTask } from "../taskCreation/models/CreatedTask";
import type { TaskCommitContext } from "../taskCreation/models/TaskCommitContext";
import { fakePowerLoom } from "./fakePowerLoom";

const URL = "http://powerloom.test";
const CONTEXT: TaskCommitContext = { pbiId: 7, vault: "demo", docsVault: "docs", parentTaskId: "RT-7-001", agent: "refiner", runId: 41, depth: 0 };

function task(overrides: Partial<CreatedTask>): CreatedTask {
  return {
    assignee: "research", kind: "task", title: "Find out", goal: "Why?", doneWhen: "Answered", outOfScope: null, effort: "lookup", reason: "Needed", evidence: [], blocking: false, dependsOn: [], options: [], steps: [], form: null, docPath: null, handoff: null,
    ...overrides,
  } as CreatedTask;
}

const handoff = (intent: string) => ({ intent, gate: "none", package: { body: "Body", refs: { results: [], items: [], notes: [] } } }) as CreatedTask["handoff"];

type Items = { items: { alias: string; prefix: string; pbiId: number | null; kind: string; assignee: string; vault: string | null; waits: string[] | null; flow: unknown; handoff: { intent: string; fromTaskId: string } | null; data: Record<string, unknown> }[] };

describe("the items a run's created tasks become", () => {
  it("name each task new:<n> for the ones after it and leave numbering, vault and placement to PowerLoom", async () => {
    const [output] = await createdTaskOutputs({} as PowerLoomDb, CONTEXT, [task({}), task({ assignee: "planning", dependsOn: ["new:1"] }), task({ assignee: "user", kind: "question", options: ["A", "B"], goal: "Which?" })]);
    const { items } = output.payload as Items;

    assert.equal(output.kind, "items");
    assert.deepEqual(items.map((item) => [item.alias, item.prefix, item.kind, item.vault]), [["new:1", "AT", "research", null], ["new:2", "DT", "planning", null], ["new:3", "Q", "question", null]]);
    assert.deepEqual(items[1].data.dependsOn, ["new:1"]);
    assert.equal(items[2].assignee, "human");
  });

  it("refuse a dependency on a task that isn't earlier, and one that names nothing", () => {
    assert.throws(() => checkDependencies([task({ dependsOn: ["new:1"] })]), /Unresolved task dependency: new:1; only earlier-created tasks may be referenced/);
    assert.throws(() => checkDependencies([task({}), task({ dependsOn: ["new:3"] })]), /new:3/);
    assert.throws(() => checkDependencies([task({ dependsOn: [" "] })]), /non-empty ID/);
    assert.doesNotThrow(() => checkDependencies([task({}), task({ dependsOn: ["new:1", "AT-7-009"] })]));
  });

  it("make a hand-off's row with its item, and wait for the sender only when it doesn't just ask", async () => {
    const withoutFlow = async (intent: string) => ((await createdTaskOutputs({} as PowerLoomDb, CONTEXT, [task({ handoff: handoff(intent) })]))[0].payload as Items).items[0];

    assert.deepEqual([(await withoutFlow("continue")).handoff?.intent, (await withoutFlow("continue")).handoff?.fromTaskId], ["continue", "RT-7-001"]);
    assert.equal((await withoutFlow("continue")).waits, null);
  });

  it("make the tasks that carry the work on wait for the items it asked", () => {
    const outputs = askedDependencyOutputs([task({ assignee: "user", kind: "question", handoff: handoff("ask") }), task({ assignee: "planning", handoff: handoff("continue") })]);

    assert.deepEqual(outputs, [{ kind: "item-dependencies", payload: { itemIds: ["new:2"], add: ["new:1"] } }]);
    assert.deepEqual(askedDependencyOutputs([task({ handoff: handoff("continue") })]), []);
  });

  it("send one journaled step and answer the ids PowerLoom numbered", async () => {
    const { steps, fetcher } = fakePowerLoom({ results: [{ ids: ["AT-7-002", null, "Q-7-003"], created: [true, false, true] }], lines: ["AT-7-002", "Q-7-003"] });
    const ids = await commitCreatedTasks({} as PowerLoomDb, URL, { rootRunId: 40, stepKey: "tasks" }, CONTEXT, [task({}), task({}), task({ assignee: "user", kind: "question" })], fetcher);

    assert.deepEqual(ids, ["AT-7-002", "Q-7-003"]);
    assert.deepEqual(steps.map((step) => [step.runId, step.rootRunId, step.stepKey, step.outputs.map((output) => output.kind)]), [[41, 40, "tasks", ["items"]]]);
  });

  it("refuse a docs task without a valid note path before anything is sent", async () => {
    await assert.rejects(createdTaskOutputs({} as PowerLoomDb, CONTEXT, [task({ assignee: "docs", docPath: null })]), /Docs task needs a note path/);
  });
});

describe("a refinement's outputs", () => {
  const refinement = { summary: "S", scopeIn: [], scopeOut: [], acGaps: [], dependencies: ["new:1"], repos: [{ name: "app", reason: "r" }], assumptions: [], relevantDocs: [], skills: [{ name: "s1", reason: "r" }], details: { blockers: [{ resolvedBy: "wait for new:1" }] } };
  const target = { id: "RT-7-001", pbiId: 7, vault: "demo" };
  const created = { tasks: [task({ assignee: "user", kind: "question" }), task({})], taskIds: ["new:1", "new:2"] };
  const extra = { agent: "better-refinement", docsRead: ["a.md"], documented: new Map([["app", "POS"]]), docsVault: "docs", stoppedEarly: false };

  it("are the refinement, the repo confirmation, the follow-up, the skills and the pages, in the order the commit wrote them", () => {
    const outputs = refinementOutputs(target, 41, { refinement: refinement as never, pages: [] }, created, extra);

    assert.deepEqual(outputs.map((output) => output.kind), ["refinement", "repo-confirmation", "items", "pbi-skills", "pbi-pages"]);
    assert.deepEqual((outputs[1].payload as { documented: object }).documented, { app: "POS" });

    const followUp = (outputs[2].payload as Items).items[0] as unknown as { attach: object; body: string; data: { dependsOn: string[] }; handoff: { body: string } };

    assert.deepEqual(followUp.attach, { kind: "refinement", excludeTaskId: "RT-7-001" });
    assert.deepEqual(followUp.data.dependsOn, ["new:1", "new:2"]);
    assert.match(followUp.handoff.body, /Refinement v@item\.refinementVersion handed/);
  });

  it("send the follow-up with the run's flow execution, for PowerLoom to skip when it was cancelled, and with none outside a flow (bug 9000019)", () => {
    const executionOf = (outputs: ReturnType<typeof refinementOutputs>) => (outputs[2].payload as { executionId: string | null }).executionId;
    const inFlow = { ...target, flow: { flowExecutionId: "FX-007", flowNodeId: "refine" } };

    assert.equal(executionOf(refinementOutputs(inFlow, 41, { refinement: refinement as never, pages: [] }, created, extra)), "FX-007");
    assert.equal(executionOf(refinementOutputs(target, 41, { refinement: refinement as never, pages: [] }, created, extra)), null);
  });

  it("have no follow-up after a budget stop, or when the run handed nothing to the user", () => {
    assert.deepEqual(refinementOutputs(target, 41, { refinement: refinement as never, pages: [] }, created, { ...extra, stoppedEarly: true }).map((output) => output.kind), ["refinement", "repo-confirmation", "pbi-skills", "pbi-pages"]);
    assert.equal(refinementOutputs(target, 41, { refinement: refinement as never, pages: [] }, { tasks: [task({})], taskIds: ["new:1"] }, extra).some((output) => output.kind === "items"), false);
  });

  it("keep new:<n> in the details until PowerLoom numbers the tasks, and name the ids it already knows", () => {
    assert.deepEqual(withTaskIds(refinement as never, ["new:1"]).dependencies, ["new:1"]);
    assert.deepEqual(withTaskIds(refinement as never, ["AT-7-005"]).dependencies, ["AT-7-005"]);
  });
});

describe("the other items a run writes", () => {
  it("number findings across the app under the task, and write none for a run with none", async () => {
    const { steps, fetcher } = fakePowerLoom({ results: [{ ids: ["F-003"], created: [true] }] });
    const row = { id: "WT-1", pbiId: 7, vault: "demo", flowExecutionId: "FX-001" } as never;
    const finding = { type: "issue", project: "PowerLoom", title: "T", text: "X", impact: "I", action: "A", evidence: [], default: [], options: [] } as never;

    assert.deepEqual(await insertFindings(URL, row, 41, [finding], fetcher), ["F-003"]);
    assert.deepEqual(await insertFindings(URL, row, 41, [], fetcher), []);
    assert.deepEqual([steps.length, steps[0].stepKey], [1, "findings"]);

    const item = (steps[0].outputs[0].payload as Items).items[0] as unknown as { globalNumber: boolean; pbiId: number; parentId: string; flowExecutionId: string };

    assert.deepEqual([item.globalNumber, item.pbiId, item.parentId, item.flowExecutionId], [true, 7, "WT-1", "FX-001"]);
  });

  it("write a research result with its pages and supersede the earlier ones by alias", async () => {
    const { steps, fetcher } = fakePowerLoom({ lines: ["RR-7-001"] });
    const result = { conclusion: "C", findings: [], bugs: [], options: [], notFound: [], confidence: "high", relevantDocs: [], startPoints: [], nextReason: "n" } as never;
    const lines = await commitResearchResult(URL, { rootRunId: 41, stepKey: "research-result" }, { id: "AT-7-001", pbiId: 7, title: "Q", vault: "demo" } as never, 41, "research", { result, pages: [{ url: "https://x/wiki/spaces/A/pages/1/P", why: "w" }] }, [], { commits: {}, docsRead: [], docsVault: "docs" }, fetcher);

    assert.deepEqual(lines, ["RR-7-001"]);
    assert.deepEqual(steps[0].outputs.map((output) => output.kind), ["items", "pbi-pages", "supersede-results"]);
    assert.deepEqual(steps[0].outputs[2].payload, { taskId: "AT-7-001", keepId: "@item.result", actor: "agent:research" });
  });

  it("ask for the git identity once per PBI: a unique-key item, none for a task without a PBI", async () => {
    const { steps, fetcher } = fakePowerLoom({ results: [{ ids: ["HT-7-004"], created: [true] }] });

    assert.equal(await askUserForGitIdentity(URL, { id: "AT-7-001", pbiId: 7 } as never, "no identity", 41, fetcher), "HT-7-004");
    assert.equal(await askUserForGitIdentity(URL, { id: "AT-001", pbiId: null } as never, "no identity", 41, fetcher), null);
    assert.equal((steps[0].outputs[0].payload as { items: { uniqueKey: boolean }[] }).items[0].uniqueKey, true);
    assert.equal(steps.length, 1);
  });
});
