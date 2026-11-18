import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ExecutionBlock } from "@/models/ExecutionBlock";
import type { TaskEntryRef } from "@/models/TaskEntryRef";
import type { TaskOutsideFlow } from "@/models/TaskOutsideFlow";
import { tasksPageEntries } from "./tasksPageEntries";

function block(id: string): ExecutionBlock {
  return { id, flowName: "F", status: "running", waitsOnYou: false, badge: { tone: "running", label: "running" }, target: { kind: "task", label: "", url: "" }, targetTitle: null, targetDeleted: false, startedAt: "", lastChangeAt: "", steps: [], progress: { done: 0, total: 0 } };
}

function task(id: string): TaskOutsideFlow {
  return { id, kind: "review", title: id, status: "open", bucket: "done", updatedAt: "" };
}

describe("tasksPageEntries", () => {
  it("keeps the database's order, tasks and executions mixed, and names each entry's group", () => {
    const refs: TaskEntryRef[] = [
      { kind: "execution", id: "FX-3", group: "you" },
      { kind: "task", id: "HT-1", group: "you" },
      { kind: "execution", id: "FX-2", group: "working" },
      { kind: "task", id: "CR-1", group: "done" },
    ];

    const entries = tasksPageEntries(refs, [block("FX-2"), block("FX-3")], [task("CR-1"), task("HT-1")]);

    assert.deepEqual(entries.map((entry) => [entry.key, entry.group]), [["FX-3", "you"], ["HT-1", "you"], ["FX-2", "working"], ["CR-1", "done"]]);
  });

  it("leaves out a ref whose row is gone", () => {
    assert.deepEqual(tasksPageEntries([{ kind: "task", id: "HT-9", group: "you" }], [], []), []);
  });

  it("is empty when nothing is shown", () => {
    assert.deepEqual(tasksPageEntries([], [], []), []);
  });
});
