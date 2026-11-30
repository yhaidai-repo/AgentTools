import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { localItem } from "@powerloom/db";
import { isEditableTask, isReopenedByExecution, isRerunnableTask } from "./rerunTask";

type ItemRow = typeof localItem.$inferSelect;

function task(fields: Partial<ItemRow>): ItemRow {
  return { assignee: "agent:*", kind: "research", status: "open", attempts: 0, heldBy: [], ...fields } as ItemRow;
}

describe("isRerunnableTask", () => {
  it("offers Re-run on a finished or blocked agent task, and on one that failed and waits for another attempt", () => {
    assert.equal(isRerunnableTask(task({ status: "done" })), true);
    assert.equal(isRerunnableTask(task({ status: "blocked" })), true);
    assert.equal(isRerunnableTask(task({ status: "cancelled" })), true);
    assert.equal(isRerunnableTask(task({ status: "cancelled", assignee: "human" })), false);
    assert.equal(isRerunnableTask(task({ attempts: 1 })), true);
    assert.equal(isRerunnableTask(task({ heldBy: ["rate limited; agents are paused until the limit resets"] })), true);
  });

  it("not on a task that waits, blocked, for a flow to take it; once in an execution its re-run is the flow's as before", () => {
    assert.equal(isRerunnableTask(task({ status: "blocked", data: { forFlow: "FL-003" } })), false);
    assert.equal(isRerunnableTask(task({ status: "cancelled", data: { forFlow: "FL-003" } })), false);
    assert.equal(isRerunnableTask(task({ status: "blocked", flowExecutionId: "FX-001", data: { forFlow: "FL-003" } })), true);
  });

  it("not on a task of a finished execution: that execution's own Re-run reopens it", () => {
    assert.equal(isRerunnableTask({ ...task({ status: "done", flowExecutionId: "FX-001" }), inFinishedExecution: true }), false);
    assert.equal(isRerunnableTask({ ...task({ status: "cancelled", flowExecutionId: "FX-001" }), inFinishedExecution: true }), false);
    assert.equal(isRerunnableTask({ ...task({ status: "done", flowExecutionId: "FX-002" }), inFinishedExecution: false }), true);
  });

  it("not on a fresh open task, a running one, a human task or a research result", () => {
    assert.equal(isRerunnableTask(task({})), false);
    assert.equal(isRerunnableTask(task({ status: "in-progress", attempts: 1 })), false);
    assert.equal(isRerunnableTask(task({ assignee: "human", status: "done" })), false);
    assert.equal(isRerunnableTask(task({ kind: "research-result", status: "done" })), false);
  });
});

describe("isReopenedByExecution", () => {
  it("is a stopped or finished step of a finished execution: the page sends the person to the execution's Continue, which its own is refused for", () => {
    for (const status of ["blocked", "cancelled", "done"] as const) {
      const step = { ...task({ status, flowExecutionId: "FX-209" }), inFinishedExecution: true };

      assert.equal(isRerunnableTask(step), false, status);
      assert.equal(isReopenedByExecution(step), true, status);
    }
  });

  it("is not a task that continues on its own, a step of a running execution, or a task nothing reopens", () => {
    assert.equal(isReopenedByExecution({ ...task({ status: "blocked", flowExecutionId: "FX-209" }), inFinishedExecution: false }), false);
    assert.equal(isReopenedByExecution(task({ status: "blocked" })), false);
    assert.equal(isReopenedByExecution({ ...task({ status: "blocked", flowExecutionId: "FX-209" }), inFinishedExecution: true, assignee: "human" }), false);
    assert.equal(isReopenedByExecution({ ...task({ status: "open", flowExecutionId: "FX-209" }), inFinishedExecution: true }), false);
    assert.equal(isReopenedByExecution({ ...task({ status: "blocked", flowExecutionId: null }), inFinishedExecution: true }), false);
  });
});

describe("isEditableTask", () => {
  it("is an agent task that no run works on: open, blocked or done", () => {
    assert.deepEqual(["open", "blocked", "done", "in-progress", "cancelled"].map((status) => isEditableTask(task({ status: status as ItemRow["status"] }))), [true, true, true, false, false]);
    assert.equal(isEditableTask(task({ assignee: "human" })), false);
    assert.equal(isEditableTask(task({ kind: "research-result" })), false);
  });
});
