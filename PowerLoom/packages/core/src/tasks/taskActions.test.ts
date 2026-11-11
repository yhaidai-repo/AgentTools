import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { NON_TASK_KINDS, TASK_ACTIONS, actionLabel, isTaskKind } from "./taskActions";

describe("the actions of a task", () => {
  it("are the eight task types under the labels people use", () => {
    assert.deepEqual(TASK_ACTIONS.map((action) => action.label), ["Refine", "Research", "Plan", "Implement", "Test", "Review", "Demonstrate", "Document"]);
    assert.deepEqual(TASK_ACTIONS.map((action) => action.kind), ["refinement", "research", "planning", "implement", "test", "review", "demonstration", "docs"]);
  });

  it("read the legacy design as Plan and title a type an agent added", () => {
    assert.equal(actionLabel("design"), "Plan");
    assert.equal(actionLabel("security-review"), "Security review");
  });
});

describe("tasks and other items", () => {
  it("count every action, the system tasks and the types agents added as tasks", () => {
    for (const kind of [...TASK_ACTIONS.map((action) => action.kind), "design", "vault-review", "meeting", "security-review"]) {
      assert.equal(isTaskKind(kind), true, kind);
    }
  });

  it("leave questions, findings, human tasks and results out", () => {
    assert.deepEqual([...NON_TASK_KINDS].sort(), ["demonstration-result", "finding", "human", "question", "research-result", "test-report"]);

    for (const kind of NON_TASK_KINDS) {
      assert.equal(isTaskKind(kind), false, kind);
    }
  });
});
