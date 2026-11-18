import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ExecutionBlock } from "@/models/ExecutionBlock";
import type { TaskOutsideFlow } from "@/models/TaskOutsideFlow";
import { tasksPageEntries } from "./tasksPageEntries";

function block(id: string, status: ExecutionBlock["status"], waitsOnYou: boolean, lastChangeAt: string): ExecutionBlock {
  return { id, flowName: "F", status, waitsOnYou, target: { kind: "task", label: "", url: "" }, targetTitle: null, targetDeleted: false, startedAt: "", lastChangeAt, steps: [], progress: { done: 0, total: 0 } };
}

function task(id: string, bucket: TaskOutsideFlow["bucket"], updatedAt: string): TaskOutsideFlow {
  return { id, kind: "review", title: id, status: "open", bucket, updatedAt };
}

describe("tasksPageEntries", () => {
  it("puts what waits on you first, then running executions, then the latest change, tasks and executions mixed", () => {
    const executions = [block("FX-1", "done", false, "2026-11-09T10:00:00.000Z"), block("FX-2", "running", false, "2026-11-09T08:00:00.000Z"), block("FX-3", "running", true, "2026-11-09T07:00:00.000Z")];
    const outside = [task("CR-1", "done", "2026-11-09T11:00:00.000Z"), task("HT-1", "you", "2026-11-09T06:00:00.000Z"), task("WT-1", "done", "2026-11-09T09:00:00.000Z")];

    const keys = tasksPageEntries(executions, outside).map((entry) => entry.key);

    assert.deepEqual(keys, ["FX-3", "HT-1", "FX-2", "CR-1", "FX-1", "WT-1"]);
  });

  it("is empty when nothing is shown", () => {
    assert.deepEqual(tasksPageEntries([], []), []);
  });
});
