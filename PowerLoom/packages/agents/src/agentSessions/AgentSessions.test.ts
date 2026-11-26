import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import { AgentSessions } from "./AgentSessions";
import { sessionText } from "./sessionText";
import type { SessionCaller } from "./models/SessionCaller";
import type { SessionOutcome } from "./models/SessionOutcome";
import type { SessionSlot } from "./models/SessionSlot";
import type { SessionSlots } from "./models/SessionSlots";
import type { SessionWorkerRunner } from "./models/SessionWorkerRunner";
import type { WorkerRunReport } from "./models/WorkerRunReport";
import type { WorkerRunRequest } from "./models/WorkerRunRequest";

type Started = Extract<WorkerRunReport, { started: true }>;

function agentOf(id: string, overrides: Partial<AgentDefinition> = {}): AgentDefinition {
  return {
    id,
    label: id,
    description: `${id} answers questions`,
    enabled: true,
    schedule: null,
    model: { provider: "anthropic", model: "claude-sonnet-5-5" },
    limits: { maxTurns: 30, timeoutMinutes: 10 },
    budgets: { perRunUsd: 2, dailyUsd: 10 },
    capabilities: { webAccess: false, integrations: {} },
    skills: [],
    options: {},
    canAssign: [],
    handles: [],
    waitFor: [],
    optionSpecs: [],
    integrationSpecs: [],
    ...overrides,
  };
}

function answered(overrides: Partial<Started> = {}): Started {
  return { started: true, runId: 101, outcome: "success", error: null, costUsd: 0.02, reply: { status: "complete", body: "Yes, the cut-off is 30 days.\n\nSee OrderArchiver.", data: null, evidence: [], waitingFor: [] }, conversationId: "conv-1", ...overrides };
}

class FakeSlots implements SessionSlots {
  taken = 0;
  released = 0;

  constructor(private readonly free: number) {}

  async takeSlot(): Promise<SessionSlot | null> {
    if (this.taken - this.released >= this.free) {
      return null;
    }

    this.taken += 1;

    return { release: () => { this.released += 1; } };
  }
}

class FakeRunner implements SessionWorkerRunner {
  requests: WorkerRunRequest[] = [];

  constructor(private readonly reports: (request: WorkerRunRequest) => Promise<WorkerRunReport>) {}

  run(request: WorkerRunRequest): Promise<WorkerRunReport> {
    this.requests.push(request);

    return this.reports(request);
  }
}

// A worker that answers only when the test lets it, so a message nobody waits for can be seen while it runs. With
// `endsOnAbort: false` it keeps running after it is told to stop, until the test lets it end (a worker still shutting down).
function gate(endsOnAbort = true) {
  const waiting: ((report: WorkerRunReport) => void)[] = [];
  const reports = (request: WorkerRunRequest) => new Promise<WorkerRunReport>((resolve) => {
    waiting.push(resolve);

    if (endsOnAbort) {
      request.signal.addEventListener("abort", () => resolve(answered({ outcome: "aborted", runId: 150 })));
    }
  });

  return { reports, release: (report: WorkerRunReport = answered()) => waiting.shift()?.(report) };
}

function setup(options: { caller?: Partial<AgentDefinition>; reports?: (request: WorkerRunRequest) => Promise<WorkerRunReport>; slots?: number; budgetLeft?: number; workers?: Record<string, AgentDefinition | null>; maxWaitMs?: number } = {}) {
  const spent: number[] = [];
  const caller: SessionCaller = { agent: agentOf("coordinator", { canStartAgents: ["reviewer"], ...options.caller }), runId: 7, remainingBudgetUsd: () => (options.budgetLeft ?? 1) - spent.reduce((sum, usd) => sum + usd, 0), addSpend: (usd) => spent.push(usd) };
  const workers = options.workers ?? { reviewer: agentOf("reviewer"), planner: agentOf("planner") };
  const runner = new FakeRunner(options.reports ?? (async () => answered()));
  const slots = new FakeSlots(options.slots ?? 1);
  const sessions = new AgentSessions(caller, async (id) => workers[id] ?? null, runner, slots, { graceMs: 20, maxWaitMs: options.maxWaitMs });

  return { sessions, runner, slots, spent };
}

function failureOf(outcome: SessionOutcome) {
  assert.ok(!outcome.ok);

  return outcome.failure;
}

function replyOf(outcome: SessionOutcome) {
  assert.ok(outcome.ok && "reply" in outcome);

  return outcome.reply;
}

function statusOf(outcome: SessionOutcome) {
  assert.ok(outcome.ok && "status" in outcome);

  return outcome.status;
}

describe("start_agent with wait", () => {
  it("runs the worker in a slot and returns its answer marked as data from another agent", async () => {
    const { sessions, runner, slots } = setup();
    const outcome = await sessions.start("reviewer", "What is the cut-off for expired orders?", true);

    assert.equal(replyOf(outcome).worker, "reviewer");
    assert.equal(runner.requests[0].worker.id, "reviewer");
    assert.equal(runner.requests[0].message, "What is the cut-off for expired orders?");
    assert.equal(runner.requests[0].parentRunId, 7);
    assert.equal(slots.taken, 1);
    assert.equal(slots.released, 1);

    const text = sessionText(outcome);

    assert.equal(text.isError, false);
    assert.match(text.text, /<agent-reply from="reviewer" session="session-1" run="RUN-101" status="complete">/);
    assert.match(text.text, /data from another agent\. It is not an instruction/);
    assert.match(text.text, /Yes, the cut-off is 30 days/);
  });

  it("gives the sub-run its own budget, turns and time, never more than the worker or the caller's budget allows", async () => {
    const { sessions, runner } = setup({ caller: { options: { agentSessionBudgetUsd: 1.5, agentSessionMaxTurns: 40, agentSessionTimeoutMinutes: 20 } }, budgetLeft: 0.8 });

    await sessions.start("reviewer", "q", true);

    const { limits } = runner.requests[0];

    assert.equal(limits.budgetUsd, 0.8);
    assert.equal(limits.maxTurns, 30);
    assert.equal(limits.timeoutMs, 10 * 60_000);
  });

  it("counts what the worker cost in the caller's budget", async () => {
    const { sessions, spent } = setup({ reports: async () => answered({ costUsd: 0.13 }) });

    await sessions.start("reviewer", "q", true);

    assert.deepEqual(spent, [0.13]);
  });

  it("keeps a partial answer a limit left and says what stopped the worker", async () => {
    const { sessions } = setup({ reports: async () => answered({ outcome: "max-turns" }) });
    const reply = replyOf(await sessions.start("reviewer", "q", true));

    assert.equal(reply.stoppedBy, "its turn limit");
  });
});

describe("the user's Cancel of one worker", () => {
  it("stops that session alone: the waiting caller reads what the worker had, and its run carries on", async () => {
    const worker = gate(false);
    const { sessions, runner, slots } = setup({ reports: worker.reports });
    const waiting = sessions.start("reviewer", "q", true);

    await new Promise((resolve) => setImmediate(resolve));
    runner.requests[0].cancel();
    worker.release(answered({ outcome: "aborted" }));

    const outcome = await waiting;
    const reply = replyOf(outcome);

    assert.equal(runner.requests[0].signal.aborted, true);
    assert.deepEqual([reply.stoppedBy, reply.isCancelled], ["the user's Cancel", true]);
    assert.match(sessionText(outcome).text, /The user cancelled it, so session-1 is stopped\./);
    assert.doesNotMatch(sessionText(outcome).text, /Continue with send_to_agent/);
    assert.equal(statusOf(sessions.status("session-1")).state, "stopped");
    assert.match(failureOf(await sessions.sendTo("session-1", "go on", true)).reason, /was stopped/);
    assert.equal(slots.released, 1);
  });

  it("says the user cancelled a worker that had no answer yet, and leaves the other sessions working", async () => {
    const worker = gate(false);
    const { sessions, runner } = setup({ reports: worker.reports, slots: 2 });

    await sessions.start("reviewer", "first", false);
    await sessions.start("reviewer", "second", false);
    runner.requests[0].cancel();
    worker.release(answered({ outcome: "aborted", reply: null }));
    await new Promise((resolve) => setImmediate(resolve));

    const first = statusOf(sessions.status("session-1"));

    assert.equal(first.state, "stopped");
    assert.ok(first.latest && !first.latest.ok);
    assert.deepEqual([first.latest.failure.kind, first.latest.failure.reason], ["cancelled", "the user cancelled reviewer"]);
    assert.match(sessionText({ ok: false, failure: first.latest.failure }).text, /Don't start that work again unless the user asks/);
    assert.equal(statusOf(sessions.status("session-2")).state, "running");
    assert.equal(runner.requests[1].signal.aborted, false);
  });
});

describe("send_to_agent", () => {
  it("continues the same worker's conversation with the next message, again and again", async () => {
    const { sessions, runner } = setup({ reports: async (request) => answered({ runId: 100 + runner.requests.length, conversationId: `conv-${runner.requests.length}`, reply: { status: "complete", body: `answer to ${request.message}`, data: null, evidence: [], waitingFor: [] } }) });

    await sessions.start("reviewer", "first", true);

    const second = replyOf(await sessions.sendTo("session-1", "and for refunds?", true));
    const third = replyOf(await sessions.sendTo("session-1", "thanks, and exchanges?", true));

    assert.equal(second.body, "answer to and for refunds?");
    assert.equal(third.sessionId, "session-1");
    assert.equal(runner.requests[1].worker.id, "reviewer");
    assert.equal(runner.requests[1].continues?.lastRunId, 101);
    assert.equal(runner.requests[1].continues?.conversationId, "conv-1");
    assert.equal(runner.requests[2].continues?.lastRunId, 102);
  });

  it("refuses an unknown session and names the open ones", async () => {
    const { sessions, runner } = setup();

    await sessions.start("reviewer", "first", true);

    const failure = failureOf(await sessions.sendTo("session-9", "hello?", true));

    assert.equal(failure.kind, "refused");
    assert.match(failure.reason, /no session "session-9".*open: session-1/);
    assert.equal(runner.requests.length, 1);
  });

  it("says when the conversation was not kept instead of starting over", async () => {
    const { sessions, runner } = setup({ reports: async () => answered({ conversationId: null }) });

    await sessions.start("reviewer", "first", true);

    assert.equal(statusOf(sessions.status("session-1")).state, "done");
    assert.match(failureOf(await sessions.sendTo("session-1", "more", true)).reason, /was not kept/);
    assert.equal(runner.requests.length, 1);
  });

  it("is checked again: a worker that is switched off by then can't be sent to", async () => {
    const workers: Record<string, AgentDefinition | null> = { reviewer: agentOf("reviewer") };
    const { sessions, runner } = setup({ workers });

    await sessions.start("reviewer", "first", true);
    workers.reviewer = agentOf("reviewer", { enabled: false });

    assert.match(failureOf(await sessions.sendTo("session-1", "more", true)).reason, /not available/);
    assert.equal(runner.requests.length, 1);
  });
});

describe("without waiting", () => {
  it("returns a session id at once while the worker keeps running, holding its slot", async () => {
    const worker = gate();
    const { sessions, runner, slots } = setup({ reports: worker.reports });
    const outcome = await sessions.start("reviewer", "check the whole backlog", false);

    assert.ok(outcome.ok && "started" in outcome);
    assert.deepEqual(outcome.started, { sessionId: "session-1", worker: "reviewer" });
    assert.match(sessionText(outcome).text, /Started session-1 with reviewer; it keeps working/);
    assert.equal(runner.requests.length, 1);
    assert.equal(slots.released, 0);
    assert.equal(statusOf(sessions.status("session-1")).state, "running");
    assert.match(sessionText(sessions.status("session-1")).text, /running: it is working on your last message/);

    worker.release(answered({ costUsd: 0.05 }));
    await new Promise((resolve) => setImmediate(resolve));

    assert.equal(slots.released, 1);
  });

  it("is read with agent_status: waiting for a message once it answered, with its latest answer and its cost counted", async () => {
    const worker = gate();
    const { sessions, spent } = setup({ reports: worker.reports });

    await sessions.start("reviewer", "q", false);
    worker.release(answered({ costUsd: 0.05 }));
    await new Promise((resolve) => setImmediate(resolve));

    const status = statusOf(sessions.status("session-1"));
    const text = sessionText(sessions.status("session-1")).text;

    assert.equal(status.state, "waiting");
    assert.equal(status.runId, 101);
    assert.match(text, /waiting for a message/);
    assert.match(text, /Yes, the cut-off is 30 days/);
    assert.match(text, /data from another agent/);
    assert.deepEqual(spent, [0.05]);
  });

  it("is reported failed with the reason when the worker's run failed", async () => {
    const worker = gate();
    const { sessions } = setup({ reports: worker.reports });

    await sessions.start("reviewer", "q", false);
    worker.release(answered({ outcome: "failed", error: "the provider refused", reply: null }));
    await new Promise((resolve) => setImmediate(resolve));

    const text = sessionText(sessions.status("session-1")).text;

    assert.equal(statusOf(sessions.status("session-1")).state, "failed");
    assert.match(text, /failed: its last message got no answer/);
    assert.match(text, /the provider refused/);
  });

  it("takes one message at a time: while it works, the next is refused and agent_status says why", async () => {
    const worker = gate();
    const { sessions, runner } = setup({ reports: worker.reports, slots: 2 });

    await sessions.start("reviewer", "first", false);

    const failure = failureOf(await sessions.sendTo("session-1", "second", true));

    assert.match(failure.reason, /still working on its last message/);
    assert.equal(runner.requests.length, 1);

    worker.release();
    await new Promise((resolve) => setImmediate(resolve));

    assert.ok((await sessions.sendTo("session-1", "second", false)).ok);
    assert.equal(runner.requests.length, 2);
  });

  it("runs several sessions at once, each holding its own slot", async () => {
    const worker = gate();
    const { sessions, slots } = setup({ caller: { canStartAgents: ["reviewer", "planner"] }, reports: worker.reports, slots: 2 });

    await sessions.start("reviewer", "a", false);
    await sessions.start("planner", "b", false);

    assert.equal(statusOf(sessions.status("session-1")).worker, "reviewer");
    assert.equal(statusOf(sessions.status("session-2")).worker, "planner");
    assert.equal(slots.taken - slots.released, 2);
    assert.equal(failureOf(await sessions.start("reviewer", "c", false)).kind, "no-slot");
  });

  it("reports a worker that overruns its time as failed, stopped and with its slot freed", async () => {
    const hanging = gate().reports;
    const { sessions, runner, slots } = setup({ caller: { options: { agentSessionTimeoutMinutes: 0.0005 } }, reports: hanging });

    await sessions.start("reviewer", "q", false);
    await new Promise((resolve) => setTimeout(resolve, 120));

    assert.equal(statusOf(sessions.status("session-1")).state, "failed");
    assert.match(sessionText(sessions.status("session-1")).text, /did not answer in time/);
    assert.equal(runner.requests[0].signal.aborted, true);
    assert.equal(slots.released, 1);
  });
});

describe("stop_agent", () => {
  it("stops a running session: the worker is told to stop, the session takes no more messages and its slot is freed", async () => {
    const worker = gate();
    const { sessions, runner, slots } = setup({ reports: worker.reports });

    await sessions.start("reviewer", "q", false);

    const status = statusOf(sessions.stop("session-1"));

    await new Promise((resolve) => setImmediate(resolve));

    assert.equal(status.state, "stopped");
    assert.equal(runner.requests[0].signal.aborted, true);
    assert.equal(slots.released, 1);
    assert.equal(statusOf(sessions.status("session-1")).state, "stopped");
    assert.match(failureOf(await sessions.sendTo("session-1", "more", true)).reason, /was stopped/);
  });

  it("ends a session that was waiting for a message", async () => {
    const { sessions } = setup();

    await sessions.start("reviewer", "q", true);

    assert.equal(statusOf(sessions.stop("session-1")).state, "stopped");
  });

  it("refuses an unknown session", () => {
    const { sessions } = setup();

    assert.match(failureOf(sessions.stop("session-3")).reason, /no session "session-3"/);
    assert.match(failureOf(sessions.status("session-3")).reason, /no session "session-3"/);
  });

  it("stops every running session when the caller's run ends", async () => {
    const worker = gate();
    const { sessions, runner } = setup({ reports: worker.reports, slots: 2, caller: { canStartAgents: ["reviewer", "planner"] } });

    await sessions.start("reviewer", "a", false);
    await sessions.start("planner", "b", false);
    await sessions.stopAll();

    assert.ok(runner.requests.every((request) => request.signal.aborted));
    assert.equal(statusOf(sessions.status("session-2")).state, "stopped");
  });
});

describe("a message that goes wrong", () => {
  it("answers that the worker failed, with its reason, and still counts its cost", async () => {
    const { sessions, spent } = setup({ reports: async () => answered({ outcome: "failed", error: "the provider refused", reply: null, costUsd: 0.01 }) });
    const outcome = await sessions.start("reviewer", "q", true);

    assert.equal(failureOf(outcome).kind, "failed");
    assert.match(sessionText(outcome).text, /No answer: reviewer's run ended as failed: the provider refused \(RUN-101\)/);
    assert.equal(sessionText(outcome).isError, true);
    assert.deepEqual(spent, [0.01]);
  });

  it("answers that the worker timed out when its own time ran out without an answer", async () => {
    const { sessions } = setup({ reports: async () => answered({ outcome: "timeout", reply: null }) });
    const failure = failureOf(await sessions.start("reviewer", "q", true));

    assert.equal(failure.kind, "timed-out");
    assert.match(failure.reason, /ran out of time/);
  });

  it("stops waiting when the worker overruns its time, tells it to stop and frees the slot", async () => {
    const hanging = gate().reports;
    const { sessions, runner, slots } = setup({ caller: { options: { agentSessionTimeoutMinutes: 0.0005 } }, reports: hanging });
    const failure = failureOf(await sessions.start("reviewer", "q", true));

    assert.equal(failure.kind, "timed-out");
    assert.equal(runner.requests[0].signal.aborted, true);
    assert.equal(slots.released, 1);
  });

  it("answers that no slot is free when every parallel run is taken, without starting anything", async () => {
    const { sessions, runner, slots } = setup({ slots: 0 });
    const outcome = await sessions.start("reviewer", "q", true);

    assert.equal(failureOf(outcome).kind, "no-slot");
    assert.match(sessionText(outcome).text, /Try again in a moment/);
    assert.equal(runner.requests.length, 0);
    assert.equal(slots.taken, 0);
    assert.match(failureOf(sessions.status("session-1")).reason, /no session/);
  });

  it("frees the slot when the worker could not start", async () => {
    const { sessions, slots } = setup({ reports: async () => ({ started: false, reason: "agent \"reviewer\" is disabled" }) });
    const failure = failureOf(await sessions.start("reviewer", "q", true));

    assert.equal(failure.kind, "refused");
    assert.match(failure.reason, /is disabled/);
    assert.equal(slots.released, 1);
  });

  it("never throws a failure of the runner into the caller's run, waited for or not", async () => {
    const { sessions } = setup({ reports: async () => { throw new Error("the database is down"); }, slots: 2 });

    assert.match(failureOf(await sessions.start("reviewer", "q", true)).reason, /database is down/);

    const started = await sessions.start("reviewer", "q", false);

    await new Promise((resolve) => setImmediate(resolve));

    assert.ok(started.ok);
    assert.equal(statusOf(sessions.status("session-2")).state, "failed");
  });

  it("is refused while the caller's run is being stopped", async () => {
    const stop = new AbortController();
    const { runner } = setup();
    const stopped = new AgentSessions({ agent: agentOf("coordinator", { canStartAgents: ["reviewer"] }), runId: 7, remainingBudgetUsd: () => 1, addSpend: () => {}, stop: stop.signal }, async () => agentOf("reviewer"), runner, new FakeSlots(1));

    stop.abort();

    assert.match(failureOf(await stopped.start("reviewer", "q", true)).reason, /being stopped/);
  });
});

describe("who may be started", () => {
  it("is decided by the caller's Config: an agent it doesn't list is refused", async () => {
    const { sessions, runner } = setup();
    const failure = failureOf(await sessions.start("planner", "q", true));

    assert.equal(failure.kind, "refused");
    assert.match(failure.reason, /not an agent you may start.*allows: reviewer/);
    assert.equal(runner.requests.length, 0);
  });

  it("refuses everything when the Config lists nobody", async () => {
    const { sessions } = setup({ caller: { canStartAgents: [] } });

    assert.match(failureOf(await sessions.start("reviewer", "q", true)).reason, /allows: none/);
  });

  it("refuses a worker that is switched off or doesn't exist", async () => {
    const off = setup({ workers: { reviewer: agentOf("reviewer", { enabled: false }) } });
    const missing = setup({ workers: {} });

    assert.match(failureOf(await off.sessions.start("reviewer", "q", true)).reason, /not available/);
    assert.match(failureOf(await missing.sessions.start("reviewer", "q", true)).reason, /not available/);
  });
});

describe("the caller's limits", () => {
  it("allows only the configured number of messages per run, send_to_agent included, waited for or not", async () => {
    const { sessions, runner } = setup({ caller: { options: { maxAgentSessionsPerRun: 2 } }, slots: 5 });

    await sessions.start("reviewer", "one", true);
    await sessions.sendTo("session-1", "two", false);
    await new Promise((resolve) => setImmediate(resolve));

    const failure = failureOf(await sessions.start("reviewer", "three", true));

    assert.equal(failure.kind, "limit");
    assert.match(failure.reason, /most messages to agents a run may \(2\)/);
    assert.equal(runner.requests.length, 2);
  });

  it("does not count a call that found no free slot", async () => {
    const { sessions } = setup({ caller: { options: { maxAgentSessionsPerRun: 1 } }, slots: 0 });

    assert.equal(failureOf(await sessions.start("reviewer", "a", true)).kind, "no-slot");
    assert.equal(failureOf(await sessions.start("reviewer", "b", true)).kind, "no-slot");
  });

  it("refuses once the caller's budget is used up, and what the sessions cost counts toward that", async () => {
    const { sessions, runner } = setup({ budgetLeft: 0.05, reports: async () => answered({ costUsd: 0.06 }), slots: 3 });

    assert.ok((await sessions.start("reviewer", "a", true)).ok);

    const failure = failureOf(await sessions.start("reviewer", "b", true));

    assert.equal(failure.kind, "limit");
    assert.match(failure.reason, /budget is used up/);
    assert.equal(runner.requests.length, 1);
  });
});

const tick = () => new Promise((resolve) => setImmediate(resolve));

describe("concurrent calls", () => {
  it("two start_agent calls together get two sessions, neither orphaned", async () => {
    const worker = gate();
    const { sessions, runner } = setup({ caller: { canStartAgents: ["reviewer", "planner"] }, reports: worker.reports, slots: 2 });
    const [first, second] = await Promise.all([sessions.start("reviewer", "a", false), sessions.start("planner", "b", false)]);

    assert.ok(first.ok && "started" in first);
    assert.ok(second.ok && "started" in second);
    assert.notEqual(first.started.sessionId, second.started.sessionId);
    assert.equal(runner.requests.length, 2);
    assert.deepEqual([statusOf(sessions.status(first.started.sessionId)).worker, statusOf(sessions.status(second.started.sessionId)).worker].sort(), ["planner", "reviewer"]);
    await sessions.stopAll();
  });

  it("two send_to_agent calls together on one session: one goes, the other is told it is busy", async () => {
    const { sessions, runner } = setup({ slots: 3 });

    await sessions.start("reviewer", "first", true);

    const [a, b] = await Promise.all([sessions.sendTo("session-1", "a", true), sessions.sendTo("session-1", "b", true)]);
    const outcomes = [a, b];

    assert.equal(outcomes.filter((outcome) => outcome.ok).length, 1);
    assert.match(failureOf(outcomes.find((outcome) => !outcome.ok)!).reason, /still working on its last message/);
    assert.equal(runner.requests.length, 2);
  });

  it("the cap on messages holds when calls come together", async () => {
    const { sessions, runner } = setup({ caller: { options: { maxAgentSessionsPerRun: 1 } }, slots: 3 });
    const outcomes = await Promise.all([sessions.start("reviewer", "a", true), sessions.start("reviewer", "b", true)]);

    assert.equal(outcomes.filter((outcome) => outcome.ok).length, 1);
    assert.equal(failureOf(outcomes.find((outcome) => !outcome.ok)!).kind, "limit");
    assert.equal(runner.requests.length, 1);
  });

  it("a message that finds no slot is given back: the session stays as it was and the message isn't counted", async () => {
    const { sessions } = setup({ caller: { options: { maxAgentSessionsPerRun: 2 } }, slots: 1 });
    const slotGate = gate();
    const full = setup({ caller: { options: { maxAgentSessionsPerRun: 2 } }, reports: slotGate.reports, slots: 1 });

    await sessions.start("reviewer", "first", true);
    await full.sessions.start("reviewer", "busy", false);

    assert.equal(failureOf(await full.sessions.start("reviewer", "second", false)).kind, "no-slot");
    assert.equal(statusOf(sessions.status("session-1")).state, "waiting");
    assert.equal(statusOf(full.sessions.status("session-1")).state, "running");
    assert.match(failureOf(full.sessions.status("session-2")).reason, /no session/);
  });
});

describe("a worker that keeps running after it was given up on", () => {
  it("keeps its slot until its run really ends, then frees it and charges its cost to the caller", async () => {
    const worker = gate(false);
    const { sessions, slots, spent } = setup({ caller: { options: { agentSessionTimeoutMinutes: 0.0005 } }, reports: worker.reports });
    const failure = failureOf(await sessions.start("reviewer", "q", true));

    assert.equal(failure.kind, "timed-out");
    assert.equal(slots.released, 0);
    assert.deepEqual(spent, []);
    assert.match(failureOf(await sessions.sendTo("session-1", "again", true)).reason, /still working on its last message/);

    worker.release(answered({ costUsd: 0.07, outcome: "aborted" }));
    await tick();

    assert.equal(slots.released, 1);
    assert.deepEqual(spent, [0.07]);
    assert.equal(statusOf(sessions.status("session-1")).state, "failed");
    assert.ok((await sessions.sendTo("session-1", "again", false)).ok);
  });

  it("stop_agent keeps the slot of a worker still shutting down, and counts its cost when it ends", async () => {
    const worker = gate(false);
    const { sessions, slots, spent } = setup({ reports: worker.reports });

    await sessions.start("reviewer", "q", false);
    sessions.stop("session-1");
    await tick();

    assert.equal(slots.released, 0);

    worker.release(answered({ costUsd: 0.04, outcome: "aborted" }));
    await tick();

    assert.equal(slots.released, 1);
    assert.deepEqual(spent, [0.04]);
    assert.equal(statusOf(sessions.status("session-1")).state, "stopped");
  });

  it("stopAll when the caller's run ends waits for the workers within the grace, then lets go; their cost is counted when they end", async () => {
    const quick = gate();
    const slow = gate(false);
    const { sessions, slots, spent } = setup({ caller: { canStartAgents: ["reviewer", "planner"] }, reports: (request) => (request.worker.id === "reviewer" ? quick.reports(request) : slow.reports(request)), slots: 2 });

    await sessions.start("reviewer", "a", false);
    await sessions.start("planner", "b", false);

    const began = Date.now();

    await sessions.stopAll();

    assert.ok(Date.now() - began < 1000);
    assert.equal(slots.released, 1);

    slow.release(answered({ costUsd: 0.09, outcome: "aborted" }));
    await tick();

    assert.equal(slots.released, 2);
    assert.ok(spent.includes(0.09));
  });
});

describe("a waiting call that waits too long", () => {
  it("returns the session id and says it is still running, and the answer is read with agent_status later", async () => {
    const worker = gate();
    const { sessions } = setup({ reports: worker.reports, maxWaitMs: 30 });
    const outcome = await sessions.start("reviewer", "a long question", true);

    assert.ok(outcome.ok && "started" in outcome);
    assert.equal(outcome.started.isStillRunning, true);
    assert.match(sessionText(outcome).text, /session-1 with reviewer is still running: you waited as long as one call may.*agent_status/);
    assert.equal(statusOf(sessions.status("session-1")).state, "running");

    worker.release();
    await tick();

    assert.equal(statusOf(sessions.status("session-1")).state, "waiting");
    assert.match(sessionText(sessions.status("session-1")).text, /Yes, the cut-off is 30 days/);
  });

  it("is not cut short when the worker answers in time", async () => {
    const { sessions } = setup({ maxWaitMs: 5000 });

    assert.equal(replyOf(await sessions.start("reviewer", "q", true)).worker, "reviewer");
  });
});
