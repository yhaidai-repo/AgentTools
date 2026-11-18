import assert from "node:assert/strict";
import { it } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import { fakePowerLoom } from "../outputs/fakePowerLoom";
import { askedDependencyOutputs, checkDependencies, commitCreatedTasks, createdTaskOutputs } from "../taskCreation/commitCreatedTasks";
import { itemsOf } from "../taskCreation/fakeFlowDb";
import type { CreatedTask } from "../taskCreation/models/CreatedTask";
import type { TaskCommitContext } from "../taskCreation/models/TaskCommitContext";

const draft = (title: string, dependsOn: string[] = []): CreatedTask => ({ assignee: "research", kind: "task", title, dependsOn, goal: "Synthetic", doneWhen: "Done", outOfScope: null, effort: "trace", reason: "Synthetic", evidence: [], blocking: true, options: [], steps: [], form: null, docPath: null, handoff: null });
const drafts = () => [draft("First"), draft("Second", ["new:1", "HT-existing"]), draft("Third", ["new:1", "new:2"])];
const db = {} as unknown as PowerLoomDb;
const context: TaskCommitContext = { pbiId: null, vault: "demo", docsVault: "demo", parentTaskId: "AT-parent", agent: "synthetic", runId: 1, depth: 1 };
const step = { rootRunId: 1, stepKey: "tasks" };

it("describes a multi-task chain with multiple new references in original order, the references left for PowerLoom to resolve", async () => {
  const items = await itemsOf(db, context, drafts());

  assert.deepEqual(items.map((item) => item.alias), ["new:1", "new:2", "new:3"]);
  assert.deepEqual(items.map((item) => item.data.dependsOn), [[], ["new:1", "HT-existing"], ["new:1", "new:2"]]);
  assert.deepEqual(items.map((item) => item.waits), [null, null, null]);
});

it("names the tasks of a later batch after the ones before it", async () => {
  const [output] = await createdTaskOutputs(db, context, [draft("Fourth")], 2);
  const [item] = (output.payload as { items: { alias: string }[] }).items;

  assert.equal(item.alias, "new:3");
});

it("sends a chain as one items output and answers the ids PowerLoom numbered", async () => {
  const { steps, fetcher } = fakePowerLoom({ results: [{ ids: ["AT-001", "AT-002", "AT-003"] }] });

  const ids = await commitCreatedTasks(db, "http://powerloom", step, context, drafts(), fetcher);

  assert.deepEqual(ids, ["AT-001", "AT-002", "AT-003"]);
  assert.deepEqual([steps.length, steps[0].runId, steps[0].stepKey, steps[0].outputs.map((output) => output.kind)], [1, 1, "tasks", ["items"]]);
});

it("sends nothing for a run that created no task", async () => {
  const { steps, fetcher } = fakePowerLoom();

  const ids = await commitCreatedTasks(db, "http://powerloom", step, context, [], fetcher);

  assert.deepEqual([ids, steps.length], [[], 0]);
});

it("rejects unresolved references before anything is sent", async () => {
  for (const reference of ["new:0", "new:1", "new:2", "new:999999999999999999999", "new:bad"]) {
    const { steps, fetcher } = fakePowerLoom();

    await assert.rejects(commitCreatedTasks(db, "http://powerloom", step, context, [draft("Invalid", [reference])], fetcher), new RegExp(`Unresolved task dependency: ${reference}; only earlier-created tasks may be referenced`));
    assert.equal(steps.length, 0);
  }
});

it("rejects a dependency that is not a non-empty ID", () => {
  assert.throws(() => checkDependencies([draft("Invalid", [null as never])]), /Task dependency must be a non-empty ID/);
  assert.throws(() => checkDependencies([draft("Invalid", ["  "])]), /Task dependency must be a non-empty ID/);
});

it("makes the tasks that carry the run's work wait for the ones it asked, by their names", () => {
  const asked = { ...draft("Ask"), handoff: { intent: "ask", gate: "none", package: { body: "Q", refs: { results: [], items: [], notes: [] } } } } as unknown as CreatedTask;
  const carried = { ...draft("Carry"), handoff: { intent: "continue", gate: "none", package: { body: "Go", refs: { results: [], items: [], notes: [] } } } } as unknown as CreatedTask;

  assert.deepEqual(askedDependencyOutputs([asked, carried]), [{ kind: "item-dependencies", payload: { itemIds: ["new:2"], add: ["new:1"] } }]);
  assert.deepEqual(askedDependencyOutputs([carried]), []);
});
