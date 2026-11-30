import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { TaskBlockTask } from "@/models/TaskBlockTask";
import { findingOnlyBadge } from "./findingOnlyBadge";

function item(id: string, kind: string, status: string, assignee = "human"): TaskBlockTask {
  return { id, kind, status, assignee, heldBy: [], parentId: null, title: id, nodeId: null, data: { key: null, dependsOn: null }, updatedAt: "2026-11-08T10:00:00Z", lastRunAt: null, runs: [] } as TaskBlockTask;
}

describe("findingOnlyBadge", () => {
  it("says waits for you and counts the open findings of a finished execution", () => {
    const tasks = [item("F-1", "finding", "open"), item("F-2", "finding", "in-progress"), item("F-3", "finding", "done"), item("WT-1", "docs", "done", "agent:writer")];

    assert.deepEqual(findingOnlyBadge({ status: "done" }, tasks), { tone: "waits", label: "waits for you · 2 findings" });
    assert.equal(findingOnlyBadge({ status: "done" }, [item("F-1", "finding", "open")])?.label, "waits for you · 1 finding");
  });

  it("leaves a running execution, one with an open task or question, and one without open findings alone", () => {
    assert.equal(findingOnlyBadge({ status: "running" }, [item("F-1", "finding", "open")]), null);
    assert.equal(findingOnlyBadge({ status: "done" }, [item("F-1", "finding", "open"), item("HT-1", "human", "open")]), null);
    assert.equal(findingOnlyBadge({ status: "done" }, [item("F-1", "finding", "done")]), null);
  });
});
