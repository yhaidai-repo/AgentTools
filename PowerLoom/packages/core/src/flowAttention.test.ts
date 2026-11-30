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

    assert.deepEqual(attentionOf(tasks), { runInProgress: false, startable: false, waitingForItemId: "HT-1-001", heldReasons: [], isStalled: false });
  });

  it("gives the other reasons an open agent task is held, each once", () => {
    const tasks = [task("DT-1-001", "open", { heldBy: ["provider limit", "provider limit"] }), task("XT-1-002", "open", { heldBy: ["no free slot"] })];

    assert.deepEqual(attentionOf(tasks), { runInProgress: false, startable: false, waitingForItemId: null, heldReasons: ["provider limit", "no free slot"], isStalled: false });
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

    assert.deepEqual(attentionOf(tasks), { runInProgress: false, startable: false, waitingForItemId: null, heldReasons: [], isStalled: false });
  });

  // KI-013: running means an agent run is active.
  it("does not call a task running when it is marked in progress but no run is active", () => {
    const attention = attentionOf([task("DT-1-001", "in-progress", { runActive: false })]);

    assert.equal(attention.runInProgress, false);
    assert.equal(attention.isStalled, true);
  });

  it("does not call an open task startable while an item it depends on is still open, and says what it waits for", () => {
    const attention = attentionOf([task("RT-1-001", "open", { openDependencies: ["AT-1-002"] })]);

    assert.equal(attention.startable, false);
    assert.deepEqual(attention.heldReasons, ["Waiting for AT-1-002"]);
    assert.equal(attention.isStalled, false);
  });

  it("calls open work with no run, no start, no one to wait for and no reason stalled, not running", () => {
    const attention = attentionOf([task("RT-1-001", "blocked"), task("DT-1-002", "in-progress", { runActive: false })]);

    assert.equal(attention.isStalled, true);
  });

  it("never waits for you once every agent task was cancelled, dismissed or deleted, whatever question is still open", () => {
    const tasks = [task("RT-1-001", "cancelled"), task("DT-1-002", "deleted"), task("Q-1-001", "open", { kind: "question", assignee: "human" })];

    assert.deepEqual(attentionOf(tasks), { runInProgress: false, startable: false, waitingForItemId: null, heldReasons: [], isStalled: false });
  });

  it("gives the reason of a blocked agent task and does not call the execution stalled", () => {
    const reason = "The review can't start: it reviews a pull request and this task names none. Queue the review from the pull request, then Continue.";
    const tasks = [task("XT-011", "blocked", { assignee: "agent:better-review", heldBy: [reason], runs: 0, runActive: false })];

    assert.deepEqual(attentionOf(tasks), { runInProgress: false, startable: false, waitingForItemId: null, heldReasons: [reason], isStalled: false });
  });

  it("gives the reason of a blocked agent task beside its answered question", () => {
    const reason = "Budget exceeded: the run cost more than 30 USD. Raise planning's per-run budget or narrow the task, then Continue.";
    const tasks = [task("DT-39263-005", "blocked", { assignee: "agent:planning", heldBy: [reason] }), task("Q-39263-005", "answered", { kind: "question", assignee: "human" })];

    assert.deepEqual(attentionOf(tasks).heldReasons, [reason]);
    assert.equal(attentionOf(tasks).waitingForItemId, null);
  });

  it("says plain Blocked for a blocked agent task with no reason and nothing it depends on", () => {
    const attention = attentionOf([task("XT-1-001", "blocked")]);

    assert.deepEqual(attention.heldReasons, ["Blocked"]);
    assert.equal(attention.isStalled, false);
  });

  it("does not wait for a question a blocked agent task was once held behind, and still reads blocked", () => {
    const attention = attentionOf([task("DT-1-001", "blocked", { heldBy: ["Waiting for you: Q-1-001"] })]);

    assert.equal(attention.waitingForItemId, null);
    assert.deepEqual(attention.heldReasons, ["Blocked"]);
  });

  it("keeps a blocked agent task beside a startable one running and not stalled", () => {
    const attention = attentionOf([task("XT-1-001", "blocked"), task("DT-1-002", "open")]);

    assert.equal(attention.startable, true);
    assert.equal(attention.isStalled, false);
  });

  it("calls a blocked agent task beside a dead in-progress one stalled", () => {
    assert.equal(attentionOf([task("XT-1-001", "blocked"), task("DT-1-002", "in-progress", { runActive: false })]).isStalled, true);
  });

  it("still waits for you when a person's task is open beside a blocked agent task", () => {
    const attention = attentionOf([task("XT-1-001", "blocked"), task("HT-1-001", "open", { kind: "human", assignee: "human" })]);

    assert.equal(attention.waitingForItemId, "HT-1-001");
  });
});
