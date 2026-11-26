import type { AgentDefinition } from "@agenttools/config";
import { maxSessionsOf, sessionLimitsOf } from "./sessionLimits";
import type { AgentSession } from "./models/AgentSession";
import type { SessionAnswer } from "./models/SessionAnswer";
import type { SessionCaller } from "./models/SessionCaller";
import type { SessionFailureKind } from "./models/SessionFailureKind";
import type { SessionOutcome } from "./models/SessionOutcome";
import type { SessionSlot } from "./models/SessionSlot";
import type { SessionSlots } from "./models/SessionSlots";
import type { SessionState } from "./models/SessionState";
import type { SessionStatus } from "./models/SessionStatus";
import type { SessionWorkerRunner } from "./models/SessionWorkerRunner";
import type { SessionsOptions } from "./models/SessionsOptions";
import type { StartedRun } from "./models/StartedRun";
import type { WorkerRunReport } from "./models/WorkerRunReport";
import { settleWithin } from "./settleWithin";
import { waitUpTo } from "./waitUpTo";
import { WorkerAllowance } from "./WorkerAllowance";

/** How long a worker may overrun its time before the caller stops waiting and the worker is told to stop. */
export const SESSION_GRACE_MS = 30_000;

// What stopped a worker that still gave what it had, as the reply says it.
const STOPPED_BY: Record<string, string> = {
  "budget-exceeded": "its budget",
  "max-turns": "its turn limit",
  timeout: "its time limit",
  aborted: "Stop",
};

// One run's live sessions of other agents (user decision 2026-11-18: agents talk live). start_agent checks the worker
// against the caller's Config and limits, takes a free parallel slot and runs a short sub-run of it; with wait the caller
// gets its write_result inside the call (or, past maxWaitMs, the session id and "still running"), without it a session id
// at once while the worker keeps running (agent_status reads it, stop_agent ends it). send_to_agent continues the same
// worker's conversation, one message at a time. Whatever goes wrong comes back as a result saying so, never as a hang or a
// throw, also when the user cancels one worker. A session, its counted message and its state are taken before the first await, so concurrent calls can't collide.
// A worker's slot and cost are settled when its run really ends, also after a timeout or a stop. The counts and the
// sessions live as long as the caller's run.
export class AgentSessions {
  private readonly sessions = new Map<string, AgentSession>();
  private calls = 0;
  private numbered = 0;
  private readonly graceMs: number;
  private readonly maxWaitMs: number;
  private readonly allowance: WorkerAllowance;

  constructor(
    private readonly caller: SessionCaller,
    private readonly findWorker: (id: string) => Promise<AgentDefinition | null>,
    private readonly runner: SessionWorkerRunner,
    private readonly slots: SessionSlots,
    options: SessionsOptions = {},
  ) {
    this.graceMs = options.graceMs ?? SESSION_GRACE_MS;
    this.maxWaitMs = options.maxWaitMs ?? Infinity;
    this.allowance = new WorkerAllowance(caller.agent.canStartAgents ?? [], caller.flowRules ?? null);
  }

  async start(workerId: string, message: string, wait: boolean): Promise<SessionOutcome> {
    if (this.allowance.needsApproval(workerId)) {
      return this.askUser(workerId, message);
    }

    const refusal = this.reserve(workerId);

    if (refusal) {
      return refusal;
    }

    return this.begin(this.newSession(workerId), null, message, wait);
  }

  async sendTo(sessionId: string, message: string, wait: boolean): Promise<SessionOutcome> {
    const session = this.sessions.get(sessionId);

    if (!session) {
      return refused("refused", `there is no session "${sessionId}" in this run${this.knownIds()}`, null);
    }

    const problem = sendProblem(session);

    if (problem) {
      return refused("refused", problem, sessionId);
    }

    if (this.allowance.needsApproval(session.worker)) {
      return this.askUser(session.worker, message);
    }

    const refusal = this.reserve(session.worker);

    if (refusal) {
      return refusal;
    }

    const previous = session.state;

    session.state = "running";
    session.abort = new AbortController();

    return this.begin(session, previous, message, wait);
  }

  status(sessionId: string): SessionOutcome {
    const session = this.sessions.get(sessionId);

    return session ? { ok: true, status: statusOf(session) } : refused("refused", `there is no session "${sessionId}" in this run${this.knownIds()}`, null);
  }

  stop(sessionId: string): SessionOutcome {
    const session = this.sessions.get(sessionId);

    if (!session) {
      return refused("refused", `there is no session "${sessionId}" in this run${this.knownIds()}`, null);
    }

    this.stopSession(session);

    return { ok: true, status: statusOf(session) };
  }

  /** The caller's run is ending: every worker still running is told to stop, and its slot and cost are settled (within the grace). */
  async stopAll(): Promise<void> {
    const open = [...this.sessions.values()];

    open.forEach((session) => this.stopSession(session));
    await waitUpTo(Promise.all(open.map((session) => session.settled)), this.graceMs);
  }

  private stopSession(session: AgentSession, reason = "stopped by the agent that started it"): void {
    session.state = "stopped";
    session.abort?.abort(reason);
  }

  private cancelByUser(session: AgentSession): void {
    session.isCancelled = true;
    this.stopSession(session, "cancelled by the user");
  }

  // Nothing is sent or counted: the user is asked, and a later run of the task may send it.
  private async askUser(workerId: string, message: string): Promise<SessionOutcome> {
    if (this.caller.stop?.aborted) {
      return refused("refused", "the run is being stopped", null);
    }

    const reason = await this.caller.askApproval!(workerId, message);

    return refused("approval", `"${workerId}" can't be started yet: ${reason}`, null);
  }

  // The checks that need no await, and the message counted at once: two calls together can't both pass the last one.
  private reserve(workerId: string): SessionOutcome | null {
    const disallowed = this.allowance.refusalFor(workerId);

    if (disallowed) {
      return refused(disallowed.kind, disallowed.reason, null);
    }

    if (this.caller.stop?.aborted) {
      return refused("refused", "the run is being stopped", null);
    }

    if (this.calls >= maxSessionsOf(this.caller.agent)) {
      return refused("limit", `you have made the most messages to agents a run may (${maxSessionsOf(this.caller.agent)})`, null);
    }

    if (this.caller.remainingBudgetUsd() <= 0) {
      return refused("limit", "your budget is used up, so there is nothing left for another agent", null);
    }

    this.calls += 1;
    this.allowance.count(workerId);

    return null;
  }

  // A new session exists, running, from this moment (a monotonic id): stop_agent and agent_status already see it.
  private newSession(worker: string): AgentSession {
    this.numbered += 1;

    const session: AgentSession = { sessionId: `session-${this.numbered}`, worker, state: "running", lastRunId: null, conversationId: null, latest: null, turn: null, settled: null, abort: new AbortController() };

    this.sessions.set(session.sessionId, session);

    return session;
  }

  // What is left to find out takes awaits (the worker, a slot); if it fails the message is given back and the session is as it was.
  private async begin(session: AgentSession, previous: SessionState | null, message: string, wait: boolean): Promise<SessionOutcome> {
    const worker = await this.findWorker(session.worker);

    if (!worker?.enabled) {
      return this.giveBack(session, previous, "refused", `"${session.worker}" is not available (it does not exist or is switched off)`);
    }

    const slot = await this.slots.takeSlot();

    if (!slot) {
      return this.giveBack(session, previous, "no-slot", "every parallel run slot is busy now (Settings → Agents → Parallel runs)");
    }

    if (session.state === "stopped") {
      slot.release();

      return this.giveBack(session, previous, "refused", `${session.sessionId} was stopped before it started`);
    }

    session.turn = this.runTurn(worker, session, message, slot);

    return wait ? this.waitFor(session, worker) : { ok: true, started: { sessionId: session.sessionId, worker: worker.id } };
  }

  // `previous` is null for a session this message would have started: it is taken back.
  private giveBack(session: AgentSession, previous: SessionState | null, kind: SessionFailureKind, reason: string): SessionOutcome {
    this.calls -= 1;
    this.allowance.giveBack(session.worker);

    if (previous === null) {
      this.sessions.delete(session.sessionId);
    } else if (session.state !== "stopped") {
      session.state = previous;
    }

    return refused(kind, reason, this.sessions.has(session.sessionId) ? session.sessionId : null);
  }

  // Waits for the answer, but never past maxWaitMs: then the caller gets the session id and "still running" to read it later.
  private async waitFor(session: AgentSession, worker: AgentDefinition): Promise<SessionOutcome> {
    const answer = await waitUpTo(session.turn!, this.maxWaitMs);

    return answer ?? { ok: true, started: { sessionId: session.sessionId, worker: worker.id, isStillRunning: true } };
  }

  // Settles with the answer and never rejects: a message nobody waits for must not leave an unhandled rejection behind.
  private async runTurn(worker: AgentDefinition, session: AgentSession, message: string, slot: SessionSlot): Promise<SessionAnswer> {
    const limits = sessionLimitsOf(this.caller.agent, worker, this.caller.remainingBudgetUsd());
    const abort = session.abort!;
    const signal = this.caller.stop ? AbortSignal.any([abort.signal, this.caller.stop]) : abort.signal;
    const continues = session.lastRunId === null ? null : { ...session };
    const cancel = () => this.cancelByUser(session);
    const run = this.runner.run({ worker, message, parentRunId: this.caller.runId, continues, limits, signal, cancel }).catch((error: unknown): WorkerRunReport => ({ started: false, reason: `${worker.id} could not be run: ${error instanceof Error ? error.message : String(error)}` }));

    session.settled = run.then((report) => this.runEnded(session, report, slot));

    const report = await settleWithin(run, limits.timeoutMs + this.graceMs, abort);
    const answer = report ? answerOf(worker, session, report) : failure("timed-out", `${worker.id} did not answer in time (${Math.round(limits.timeoutMs / 60_000)} minutes)`, session.sessionId);

    this.settle(session, answer);

    return answer;
  }

  // The worker's run really ended (also one that was stopped or given up on): its slot is free and its cost is the caller's.
  private runEnded(session: AgentSession, report: WorkerRunReport, slot: SessionSlot): void {
    if (report.started) {
      this.caller.addSpend(report.costUsd);
      session.lastRunId = report.runId;
      session.conversationId = report.conversationId;
    }

    slot.release();
    session.settled = null;
    session.turn = null;
    session.abort = null;
  }

  // A worker the caller stopped keeps that state, whatever it was still writing.
  private settle(session: AgentSession, answer: SessionAnswer): void {
    session.latest = answer;

    if (session.state === "stopped") {
      return;
    }

    session.state = answer.ok ? (session.conversationId ? "waiting" : "done") : "failed";
  }

  private knownIds(): string {
    const ids = [...this.sessions.keys()];

    return ids.length > 0 ? ` (open: ${ids.join(", ")})` : "";
  }
}

function answerOf(worker: AgentDefinition, session: AgentSession, report: WorkerRunReport): SessionAnswer {
  if (!report.started) {
    return failure("refused", report.reason, session.sessionId);
  }

  return report.reply ? replyOf(worker, session, report) : unansweredOf(worker, session, report);
}

function replyOf(worker: AgentDefinition, session: AgentSession, report: StartedRun): SessionAnswer {
  const reply = report.reply!;

  return { ok: true, reply: { sessionId: session.sessionId, runId: report.runId, worker: worker.id, status: reply.status, body: reply.body, costUsd: report.costUsd, stoppedBy: stoppedByOf(session, report), isCancelled: session.isCancelled } };
}

// What ended a worker that still answered; null for one that finished by itself.
function stoppedByOf(session: AgentSession, report: StartedRun): string | null {
  if (report.outcome === "success") {
    return null;
  }

  return session.isCancelled ? "the user's Cancel" : (STOPPED_BY[report.outcome] ?? report.outcome);
}

function unansweredOf(worker: AgentDefinition, session: AgentSession, report: StartedRun): SessionAnswer {
  const kind = unansweredKindOf(session, report);

  return { ok: false, failure: { kind, reason: unansweredReasonOf(worker, kind, report), sessionId: session.sessionId, runId: report.runId, costUsd: report.costUsd } };
}

function unansweredKindOf(session: AgentSession, report: StartedRun): SessionFailureKind {
  if (session.isCancelled) {
    return "cancelled";
  }

  return report.outcome === "timeout" ? "timed-out" : "failed";
}

function unansweredReasonOf(worker: AgentDefinition, kind: SessionFailureKind, report: StartedRun): string {
  if (kind === "cancelled") {
    return `the user cancelled ${worker.id}`;
  }

  return kind === "timed-out" ? `${worker.id} ran out of time` : `${worker.id}'s run ended as ${report.outcome}${report.error ? `: ${report.error}` : ""}`;
}

function statusOf(session: AgentSession): SessionStatus {
  return { sessionId: session.sessionId, worker: session.worker, state: session.state, runId: session.lastRunId, latest: session.latest };
}

// A session takes one message at a time, and only while it can still carry on; a worker that is still shutting down after a
// timeout or a stop is busy too.
function sendProblem(session: AgentSession): string | null {
  if (session.state === "running" || session.settled) {
    return `${session.sessionId} is still working on its last message: read it with agent_status, or wait for it`;
  }

  if (session.state === "stopped") {
    return `${session.sessionId} was stopped: start a new session`;
  }

  return session.lastRunId !== null && !session.conversationId ? `the conversation of ${session.sessionId} was not kept, so it can't be continued: start a new session` : null;
}

function failure(kind: SessionFailureKind, reason: string, sessionId: string | null): SessionAnswer {
  return { ok: false, failure: { kind, reason, sessionId, runId: null, costUsd: 0 } };
}

function refused(kind: SessionFailureKind, reason: string, sessionId: string | null): SessionOutcome {
  return failure(kind, reason, sessionId);
}
