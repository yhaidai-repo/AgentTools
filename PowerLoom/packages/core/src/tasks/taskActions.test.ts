import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { USER_TASK_TYPES } from "../agentStages";
import { NON_TASK_KINDS, TASK_ACTIONS, actionKindsWith, actionLabel, isTaskKind, withMissingTypes } from "./taskActions";

describe("the actions of a task", () => {
  it("are the nine task types under the labels people use", () => {
    assert.deepEqual(TASK_ACTIONS.map((action) => action.label), ["Refine", "Research", "Plan", "Implement", "Test", "Review", "Demonstrate", "Document", "Fix"]);
    assert.deepEqual(TASK_ACTIONS.map((action) => action.kind), ["refinement", "research", "planning", "implement", "test", "review", "demonstration", "docs", "fix"]);
  });

  it("read the legacy design as Plan and title a type an agent added", () => {
    assert.equal(actionLabel("design"), "Plan");
    assert.equal(actionLabel("security-review"), "Security review");
  });

  it("give what a person creates on the Tasks page: the actions TaskCreation accepts, in their order, without the system tasks and the review's fix task", () => {
    assert.deepEqual(USER_TASK_TYPES, ["refinement", "research", "planning", "implement", "test", "review", "demonstration", "docs"]);
    assert.equal(USER_TASK_TYPES.every((type) => TASK_ACTIONS.some((action) => action.kind === type)), true);
    assert.equal(USER_TASK_TYPES.includes("vault-review"), false);
    assert.equal(USER_TASK_TYPES.includes("meeting"), false);
    assert.equal(USER_TASK_TYPES.includes("fix"), false);
  });

  it("keep a type a person can't pick when it is already chosen, once", () => {
    assert.deepEqual(withMissingTypes(USER_TASK_TYPES, ["vault-review"]), [...USER_TASK_TYPES, "vault-review"]);
    assert.deepEqual(withMissingTypes(USER_TASK_TYPES, ["research"]), USER_TASK_TYPES);
    assert.equal(actionLabel("vault-review"), "Vault review");
  });

  it("are what an agent may take, with the types agents added and no action twice", () => {
    const kinds = TASK_ACTIONS.map((action) => action.kind);

    assert.deepEqual(actionKindsWith(["demonstration", "security-review"]), [...kinds, "security-review"]);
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
