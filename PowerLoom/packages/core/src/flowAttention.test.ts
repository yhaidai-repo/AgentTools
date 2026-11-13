import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { attentionOf } from "./flowAttention";
import type { FlowTaskRow } from "./flowSteps";

function task(id: string, status: FlowTaskRow["status"], options: Partial<FlowTaskRow> = {}): FlowTaskRow {
  return { id, kind: "planning", status, assignee: "agent:planner", parentId: null, data: {}, runs: 1, lastRunId: 1, ...options };
}

describe("attentionOf", () => {
  it("names the person's task an execution waits on when its agent task is held behind it", () => {
    const tasks = [task("DT-1-001", "open", { heldBy: ["Waiting for you: HT-1-001"] }), task("HT-1-001", "open", { kind: "human", assignee: "human" })];

    assert.deepEqual(attentionOf(tasks), { runInProgress: false, startable: false, waitingForItemId: "HT-1-001", heldReasons: [] });
  });

  it("gives the other reasons an open agent task is held, each once", () => {
    const tasks = [task("DT-1-001", "open", { heldBy: ["provider limit", "provider limit"] }), task("XT-1-002", "open", { heldBy: ["no free slot"] })];

    assert.deepEqual(attentionOf(tasks), { runInProgress: false, startable: false, waitingForItemId: null, heldReasons: ["provider limit", "no free slot"] });
  });

  it("sees a run at work and a task an agent can start", () => {
    assert.equal(attentionOf([task("DT-1-001", "in-progress")]).runInProgress, true);
    assert.equal(attentionOf([task("DT-1-001", "open")]).startable, true);
  });

  it("names the question the dispatcher holds an agent task behind when no person's task of the execution is open", () => {
    const tasks = [task("DT-1-001", "open", { heldBy: ["Waiting for you: Q-1-001, HT-1-002"] }), task("HT-1-001", "done", { kind: "human", assignee: "human" })];

    assert.equal(attentionOf(tasks).waitingForItemId, "Q-1-001");
  });

  it("ignores closed tasks", () => {
    const tasks = [task("DT-1-001", "done"), task("HT-1-001", "done", { kind: "human", assignee: "human" })];

    assert.deepEqual(attentionOf(tasks), { runInProgress: false, startable: false, waitingForItemId: null, heldReasons: [] });
  });
});
