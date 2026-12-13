import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { attentionOf, holdsPersonItemsAsFollowUp, openFactProposalsOf, taskHeldReasons } from "./flowAttention";
import type { FlowTaskRow } from "./flowSteps";
import type { PersonItem } from "./models/PersonItem";

function task(id: string, status: FlowTaskRow["status"], options: Partial<FlowTaskRow> = {}): FlowTaskRow {
  return { id, kind: "planning", status, assignee: "agent:planner", parentId: null, data: {}, runs: 1, lastRunId: 1, ...options };
}

function question(id: string): PersonItem {
  return { id, kind: "question", status: "open", title: `Answer ${id}`, pbiId: 1, flowExecutionId: null, parentId: null };
}

function personTask(item: PersonItem, status: FlowTaskRow["status"] = "open"): FlowTaskRow {
  return task(item.id, status, { kind: item.kind, assignee: "human", person: item });
}

describe("attentionOf", () => {
  it("names the person's task an execution waits on when its agent task is held behind it", () => {
    const humanTask = { ...question("HT-1-001"), kind: "human" };
    const tasks = [task("DT-1-001", "open", { heldBy: ["Waiting for you: HT-1-001"], waitsOnPeople: [humanTask] }), task("HT-1-001", "open", { kind: "human", assignee: "human" })];

    assert.deepEqual(attentionOf(tasks), { runInProgress: false, startable: false, waitingForItemId: "HT-1-001", waitingFor: [humanTask], heldReasons: [], isStalled: false });
  });

  it("gives the other reasons an open agent task is held, each once", () => {
    const tasks = [task("DT-1-001", "open", { heldBy: ["provider limit", "provider limit"] }), task("XT-1-002", "open", { heldBy: ["no free slot"] })];

    assert.deepEqual(attentionOf(tasks), { runInProgress: false, startable: false, waitingForItemId: null, waitingFor: [], heldReasons: ["provider limit", "no free slot"], isStalled: false });
  });

  it("sees a run at work and a task an agent can start", () => {
    assert.equal(attentionOf([task("DT-1-001", "in-progress")]).runInProgress, true);
    assert.equal(attentionOf([task("DT-1-001", "open")]).startable, true);
  });

  it("names the question the dispatcher holds an agent task behind when no person's task of the execution is open", () => {
    const tasks = [task("DT-1-001", "open", { heldBy: ["Waiting for you: Q-1-001, HT-1-002"], waitsOnPeople: [question("Q-1-001"), question("HT-1-002")] }), task("HT-1-001", "done", { kind: "human", assignee: "human" })];

    assert.equal(attentionOf(tasks).waitingForItemId, "Q-1-001");
  });

  it("ignores closed tasks", () => {
    const tasks = [task("DT-1-001", "done"), task("HT-1-001", "done", { kind: "human", assignee: "human" })];

    assert.deepEqual(attentionOf(tasks), { runInProgress: false, startable: false, waitingForItemId: null, waitingFor: [], heldReasons: [], isStalled: false });
  });

  // KI-013: running means an agent run is active.
  it("does not call a task running when it is marked in progress but no run is active", () => {
    const attention = attentionOf([task("DT-1-001", "in-progress", { runActive: false })]);

    assert.equal(attention.runInProgress, false);
    assert.equal(attention.isStalled, true);
  });

  // FX-044: a task claimed a moment ago has no run yet, and the execution said "stalled" and landed in Needs you.
  it("does not call a just-claimed task stalled while its run is on the way, and says it is starting", () => {
    const tasks = [task("WT-1-206", "in-progress", { runActive: false, isStarting: true }), task("HT-1-027", "cancelled", { kind: "human", assignee: "human" })];
    const attention = attentionOf(tasks);

    assert.equal(attention.runInProgress, false);
    assert.equal(attention.isStarting, true);
    assert.equal(attention.isStalled, false);
  });

  it("calls a claimed task stalled once the starting window is over", () => {
    const attention = attentionOf([task("WT-1-206", "in-progress", { runActive: false, isStarting: false })]);

    assert.equal(attention.isStarting, undefined);
    assert.equal(attention.isStalled, true);
  });

  it("does not call an open task startable while an item it depends on is still open, and says what it waits for", () => {
    const attention = attentionOf([task("RT-1-001", "open", { openDependencies: ["AT-1-002"] })]);

    assert.equal(attention.startable, false);
    assert.deepEqual(attention.heldReasons, ["Waiting for AT-1-002"]);
    assert.equal(attention.isStalled, false);
  });

  it("calls the step startable, not held, once the answered question is off the holds that named it (KI-058, FX-303)", () => {
    const waiting = [task("RT-1-001", "open", { heldBy: ["Waiting for the agents it called: waiting for Q-1-012, RT-1-003"] }), task("RT-1-003", "open", { heldBy: ["Waiting for you: Q-1-012"] })];
    const cleaned = [task("RT-1-001", "open", { heldBy: ["Waiting for the agents it called: waiting for RT-1-003"] }), task("RT-1-003", "open", { heldBy: [] })];

    assert.equal(attentionOf(waiting).startable, false);
    assert.equal(attentionOf(cleaned).startable, true);
  });

  it("calls open work with no run, no start, no one to wait for and no reason stalled, not running", () => {
    const attention = attentionOf([task("RT-1-001", "blocked"), task("DT-1-002", "in-progress", { runActive: false })]);

    assert.equal(attention.isStalled, true);
  });

  it("never waits for you once every agent task was cancelled, dismissed or deleted, whatever question is still open", () => {
    const tasks = [task("RT-1-001", "cancelled"), task("DT-1-002", "deleted"), task("Q-1-001", "open", { kind: "question", assignee: "human" })];

    assert.deepEqual(attentionOf(tasks), { runInProgress: false, startable: false, waitingForItemId: null, waitingFor: [], heldReasons: [], isStalled: false });
  });

  it("gives the reason of a blocked agent task and does not call the execution stalled", () => {
    const reason = "The review can't start: it reviews a pull request and this task names none. Queue the review from the pull request, then Continue.";
    const tasks = [task("XT-011", "blocked", { assignee: "agent:better-review", heldBy: [reason], runs: 0, runActive: false })];

    assert.deepEqual(attentionOf(tasks), { runInProgress: false, startable: false, waitingForItemId: null, waitingFor: [], heldReasons: [reason], isStalled: false });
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

  it("waits for the person's task a blocked agent task's stop depends on", () => {
    const attention = attentionOf([task("XT-1-001", "blocked", { waitsOnPeople: [question("HT-1-001")] }), task("HT-1-001", "open", { kind: "human", assignee: "human" })]);

    assert.equal(attention.waitingForItemId, "HT-1-001");
  });

  it("lists every open question a held step waits for, each once, the first being the one it names", () => {
    const asked = [question("Q-1-002"), question("Q-1-003"), question("Q-1-004"), question("Q-1-005")];
    const tasks = [task("RT-1-001", "open", { kind: "refinement", heldBy: ["Waiting for you: Q-1-002, Q-1-003, Q-1-004, Q-1-005"], waitsOnPeople: asked }), task("DT-1-006", "open", { waitsOnPeople: [question("Q-1-003")] })];

    const attention = attentionOf(tasks);

    assert.deepEqual(attention.waitingFor?.map((item) => item.id), ["Q-1-002", "Q-1-003", "Q-1-004", "Q-1-005"]);
    assert.equal(attention.waitingForItemId, "Q-1-002");
  });

  it("does not wait for an open question of the execution that no agent task waits for", () => {
    const tasks = [task("RT-1-001", "open", { kind: "refinement", heldBy: ["Waiting for you: Q-1-002"], waitsOnPeople: [question("Q-1-002")] }), task("Q-1-001", "open", { kind: "question", assignee: "human" }), task("Q-1-008", "open", { kind: "question", assignee: "human" })];

    const attention = attentionOf(tasks);

    assert.deepEqual(attention.waitingFor?.map((item) => item.id), ["Q-1-002"]);
    assert.equal(attention.waitingForItemId, "Q-1-002");
  });

  it("does not wait for you while the only open item of the execution is a question no task waits for", () => {
    const attention = attentionOf([task("XT-1-001", "blocked", { heldBy: ["Budget exceeded"] }), task("Q-1-008", "open", { kind: "question", assignee: "human" })]);

    assert.equal(attention.waitingForItemId, null);
    assert.deepEqual(attention.waitingFor, []);
  });

  it("waits for you for the open human task and question the execution made once every agent task is done, oldest first", () => {
    const humanTask = { ...question("HT-1-002"), kind: "human", flowExecutionId: "FX-1" };
    const fact = { ...question("Q-1-003"), flowExecutionId: "FX-1" };
    const tasks = [task("DT-1-001", "done"), personTask(fact), personTask(humanTask)];

    const attention = attentionOf(tasks);

    assert.deepEqual(attention.waitingFor, [humanTask, fact]);
    assert.equal(attention.waitingForItemId, "HT-1-002");
  });

  it("leaves a closed person's item out once every agent task is done", () => {
    const tasks = [task("DT-1-001", "done"), personTask({ ...question("Q-1-002"), status: "answered" }, "answered")];

    assert.deepEqual(attentionOf(tasks).waitingFor, []);
    assert.equal(attentionOf(tasks).waitingForItemId, null);
  });

  it("names only what the held agent task waits for while it is open, not the other open questions of the execution", () => {
    const waited = ["Q-1-002", "Q-1-003", "Q-1-004", "Q-1-005"].map(question);
    const tasks = [task("RT-1-001", "open", { heldBy: ["Waiting for you: Q-1-002, Q-1-003, Q-1-004, Q-1-005"], waitsOnPeople: waited }), ...waited.map((item) => personTask(item)), personTask(question("Q-1-008"))];

    assert.deepEqual(attentionOf(tasks).waitingFor?.map((item) => item.id), ["Q-1-002", "Q-1-003", "Q-1-004", "Q-1-005"]);
  });

  it("leaves the open human task to the person in an orchestrated auto flow once every agent task is done", () => {
    const tasks = [task("CT-1-001", "done"), personTask({ ...question("HT-1-002"), kind: "human" })];

    assert.deepEqual(attentionOf(tasks, true).waitingFor, []);
    assert.equal(attentionOf(tasks, true).waitingForItemId, null);
  });
});

describe("fact proposals", () => {
  const fact = (id: string, status: PersonItem["status"] = "open"): PersonItem => ({ ...question(id), status, isFactProposal: true, flowExecutionId: "FX-1" });

  // FX-291 (2026-12-07): a Code Review flow, its review step done, kept running for two fact proposals nobody had to answer.
  it("does not wait for the open fact proposals once every agent task is done", () => {
    const tasks = [task("RT-1-001", "done"), personTask(fact("Q-1-037")), personTask(fact("Q-1-038"))];

    const attention = attentionOf(tasks);

    assert.deepEqual(attention.waitingFor, []);
    assert.equal(attention.waitingForItemId, null);
    assert.equal(attention.isStalled, false);
  });

  // FX-235 (2026-12-07): the open human task the implementation step asked is what the execution waits for, not the fact proposal beside it.
  it("waits for the open human task alone when a fact proposal is open beside it", () => {
    const humanTask = { ...question("HT-1-002"), kind: "human", flowExecutionId: "FX-1", parentId: "BT-1-001" };
    const tasks = [task("BT-1-001", "done", { kind: "implementation" }), personTask(humanTask), personTask(fact("Q-1-003"))];

    assert.deepEqual(attentionOf(tasks).waitingFor, [humanTask]);
  });

  it("lists the open fact proposals apart, oldest id first, and leaves a closed one out", () => {
    const tasks = [personTask(fact("Q-1-003")), personTask(fact("Q-1-002")), personTask(fact("Q-1-004", "answered"), "answered"), personTask(question("Q-1-005"))];

    assert.deepEqual(openFactProposalsOf(tasks).map((item) => item.id), ["Q-1-002", "Q-1-003"]);
  });
});

describe("a worker's hand-off question", () => {
  const handOff = (flagged: boolean): PersonItem => ({ ...question("Q-39391-007"), title: "Start planning for Delivery: Plan the new NJ Medicaid delta", flowExecutionId: "FX-304", parentId: "RT-39391-004", ...(flagged ? { isCoordinatorHandOff: true } : {}) });
  const senderBehind = (item: PersonItem) => task("RT-39391-004", "open", { kind: "refinement", heldBy: ["Waiting for Q-39391-007"], openDependencies: ["Q-39391-007"], waitsOnPeople: [item] });

  // FX-304 (2026-12-09): the Coordinator approved it 75 s later, yet the execution said "waits for you".
  it("is not what an Auto flow waits for the person for while the Coordinator decides it, though its sender still waits for it", () => {
    const attention = attentionOf([senderBehind(handOff(true)), personTask(handOff(true))], true);

    assert.deepEqual(attention.waitingFor, []);
    assert.equal(attention.waitingForItemId, null);
    assert.deepEqual(attention.heldReasons, ["Waiting for Q-39391-007"]);
    assert.equal(attention.isStalled, false);
  });

  it("is what the execution waits for once it is the person's: in an Ask flow, or named by the Coordinator's own hold", () => {
    const attention = attentionOf([senderBehind(handOff(false)), personTask(handOff(false))]);

    assert.deepEqual(attention.waitingFor?.map((item) => item.id), ["Q-39391-007"]);
    assert.equal(attention.waitingForItemId, "Q-39391-007");
  });

  it("is left out of the open items too once every agent task is done, and the person's question beside it stays", () => {
    const tasks = [task("RT-39391-004", "done"), personTask(handOff(true)), personTask(question("Q-39391-008"))];

    assert.deepEqual(attentionOf(tasks).waitingFor?.map((item) => item.id), ["Q-39391-008"]);
  });
});

describe("taskHeldReasons", () => {
  it("names the budget reason of a blocked task and the open items an open task depends on", () => {
    assert.deepEqual(taskHeldReasons({ status: "blocked", heldBy: ["Budget exceeded: $5.95 of $5.00"] }), ["Budget exceeded: $5.95 of $5.00"]);
    assert.deepEqual(taskHeldReasons({ status: "open", heldBy: [], openDependencies: ["XT-1-002"] }), ["Waiting for XT-1-002"]);
  });
});

describe("holdsPersonItemsAsFollowUp", () => {
  it("is true only for an orchestrated flow with approval auto", () => {
    assert.equal(holdsPersonItemsAsFollowUp({ kind: "orchestrated", approval: "auto" }), true);
    assert.equal(holdsPersonItemsAsFollowUp({ kind: "orchestrated" }), false);
    assert.equal(holdsPersonItemsAsFollowUp({ approval: "auto" }), false);
  });
});
