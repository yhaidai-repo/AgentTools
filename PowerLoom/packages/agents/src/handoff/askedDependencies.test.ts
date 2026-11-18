import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { askedDependencyOutputs } from "../taskCreation/commitCreatedTasks";
import type { CreatedTask } from "../taskCreation/models/CreatedTask";

function created(assignee: string, intent: "continue" | "ask" | "review" | "return" | null): CreatedTask {
  const handoff = intent ? { intent, gate: "none" as const, package: { body: "x", refs: { results: [], items: [], notes: [] } } } : null;

  return { assignee, kind: assignee === "user" ? "question" : "task", title: "t", goal: "g", doneWhen: "d", outOfScope: null, effort: "lookup", reason: "r", evidence: [], blocking: true, dependsOn: [], options: [], steps: [], form: null, docPath: null, handoff };
}

describe("askedDependencyOutputs", () => {
  it("makes the agent tasks that carry the work on wait for what the run asked", () => {
    const tasks = [created("implement", "continue"), created("user", "ask"), created("research", "ask"), created("planning", "return"), created("user", "review"), created("research", null)];

    const outputs = askedDependencyOutputs(tasks);

    assert.deepEqual(outputs, [{ kind: "item-dependencies", payload: { itemIds: ["new:1", "new:4"], add: ["new:2", "new:3"] } }]);
  });

  it("numbers the aliases from the first index of the commit", () => {
    const outputs = askedDependencyOutputs([created("implement", "continue"), created("user", "ask")], 3);

    assert.deepEqual(outputs, [{ kind: "item-dependencies", payload: { itemIds: ["new:4"], add: ["new:5"] } }]);
  });

  it("changes nothing without both an ask and an agent that carries the work on", () => {
    assert.deepEqual(askedDependencyOutputs([created("user", "ask"), created("user", "review")]), []);
    assert.deepEqual(askedDependencyOutputs([created("implement", "continue"), created("research", null)]), []);
  });
});
