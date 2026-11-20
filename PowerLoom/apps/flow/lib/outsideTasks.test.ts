import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { TaskOutsideFlowRow } from "@/models/TaskOutsideFlowRow";
import { taskOutsideFlowOf } from "./outsideTasks";

function row(overrides: Partial<TaskOutsideFlowRow>): TaskOutsideFlowRow {
  return { id: "RT-1", kind: "research", title: "Find it", status: "open", assignee: "agent:researcher", heldBy: [], updatedAt: new Date("2026-11-08T10:00:00Z"), lastRunAt: null, ...overrides };
}

describe("taskOutsideFlowOf", () => {
  it("shows the columns a row has, the time as text", () => {
    assert.deepEqual(taskOutsideFlowOf(row({})), { id: "RT-1", kind: "research", title: "Find it", status: "open", bucket: "open", updatedAt: "2026-11-08T10:00:00.000Z" });
  });

  it("shows an in-progress task's last run activity, and every other task's update time", () => {
    assert.equal(taskOutsideFlowOf(row({ status: "in-progress", lastRunAt: "2026-11-08T11:30:00.000Z" })).updatedAt, "2026-11-08T11:30:00.000Z");
    assert.equal(taskOutsideFlowOf(row({ status: "done", lastRunAt: "2026-11-08T11:30:00.000Z" })).updatedAt, "2026-11-08T10:00:00.000Z");
  });

  it("makes an open human task wait for you", () => {
    assert.equal(taskOutsideFlowOf(row({ kind: "human", assignee: "human" })).bucket, "you");
  });

  it("tells a held, a done and a cancelled task apart", () => {
    assert.equal(taskOutsideFlowOf(row({ heldBy: ["no repo"] })).bucket, "held");
    assert.equal(taskOutsideFlowOf(row({ status: "done" })).bucket, "done");
    assert.equal(taskOutsideFlowOf(row({ status: "dismissed" })).bucket, "cancelled");
  });
});
