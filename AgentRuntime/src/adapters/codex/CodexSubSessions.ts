import type { EventBody } from "../../EventSequence";
import type { CodexRollouts } from "./CodexRollouts";
import type { CodexThreadReport } from "./models/CodexThreadReport";
import type { OpenCodexSubSession } from "./models/OpenCodexSubSession";
import type { SpawnedRollout } from "./models/SpawnedRollout";

const MAX_DESCRIPTION_CHARS = 200;

// The sub-agents a Codex run spawns, as sessions of its trace in the shape a Claude run's have. Codex sends a spawned
// thread's work to no stream of the run (CLI 0.164.0 shows the main thread's `wait` calls only, without their threads),
// so each one is read from its own rollout: its session (its id is the thread's) opens when the rollout appears and ends
// when its latest task does. Its tokens are booked by CodexUsageMeter under its session. No session_progress is sent: the host adds a
// sub-agent's progress to the run's budget on top of the booked usage, which would count a Codex sub-agent twice.
export class CodexSubSessions {
  private path: string | null = null;
  /** Threads opened as sessions, and those there before the run. */
  private readonly known = new Set<string>();
  private readonly open = new Map<string, OpenCodexSubSession>();
  private readonly rolloutPaths = new Set<string>();

  constructor(private readonly rollouts: CodexRollouts) {}

  /** A resumed thread: the sub-agents it spawned in earlier runs aren't this run's. */
  async begin(resumedThread: string | null): Promise<void> {
    const earlier = resumedThread ? await this.spawned(resumedThread) : [];

    earlier.forEach((spawned) => this.known.add(spawned.link.id));
  }

  /** The sessions of sub-agents whose rollout appeared since the last call, and the ends of open ones whose task ended. */
  async update(threadId: string | null): Promise<EventBody[]> {
    if (!threadId) {
      return [];
    }

    const stillOpen = [...this.open.values()];
    const appeared = (await this.spawned(threadId)).filter((spawned) => !this.known.has(spawned.link.id));
    const opened = await Promise.all(appeared.map((spawned) => this.openSession(threadId, spawned)));
    const ended = await Promise.all(stillOpen.map((session) => this.endIfDone(session)));

    return [...opened.flat(), ...ended.flat()];
  }

  /** The run ended while these sub-agents still worked. The rollouts read for the run are forgotten. */
  closeOpen(): EventBody[] {
    const open = [...this.open.values()];

    this.open.clear();
    this.forgetRollouts();

    return open.map((session) => sessionEnd(session.spawned.link.id, session.report, { status: "unfinished", summary: null, at: null }));
  }

  private async spawned(threadId: string): Promise<SpawnedRollout[]> {
    this.path = this.path ?? (await this.rollouts.findThread(threadId));

    if (!this.path) {
      return [];
    }

    const spawned = await this.rollouts.findSpawnedThreads(threadId, this.path);

    this.rolloutPaths.add(this.path);
    spawned.forEach((thread) => this.rolloutPaths.add(thread.path));

    return spawned;
  }

  private forgetRollouts(): void {
    this.rolloutPaths.forEach((path) => this.rollouts.forget(path));
    this.rolloutPaths.clear();
  }

  // A rollout that can't be read yet opens nothing: the next call tries it again.
  private async openSession(threadId: string, spawned: SpawnedRollout): Promise<EventBody[]> {
    const report = await this.rollouts.threadReport(spawned.path);

    if (!report) {
      return [];
    }

    this.known.add(spawned.link.id);

    if (report.end) {
      return [sessionStart(threadId, spawned, report), sessionEnd(spawned.link.id, report, report.end)];
    }

    this.open.set(spawned.link.id, { spawned, report });

    return [sessionStart(threadId, spawned, report)];
  }

  private async endIfDone(session: OpenCodexSubSession): Promise<EventBody[]> {
    const report = await this.rollouts.threadReport(session.spawned.path) ?? session.report;

    session.report = report;

    if (!report.end) {
      return [];
    }

    this.open.delete(session.spawned.link.id);

    return [sessionEnd(session.spawned.link.id, report, report.end)];
  }
}

// A sub-agent of the main thread hangs under the main session, a nested one under the sub-agent that spawned it.
function sessionStart(threadId: string, spawned: SpawnedRollout, report: CodexThreadReport): EventBody {
  return {
    type: "session_start",
    sessionId: spawned.link.id,
    parentSessionId: spawned.link.parent === threadId ? null : spawned.link.parent,
    kind: "subagent",
    name: report.name,
    description: descriptionOf(report.prompt),
    prompt: report.prompt,
    taskId: spawned.link.id,
    // spawn_agent returns at once; the sub-agent works on beside its parent, which waits for it with `wait`.
    background: true,
    inferred: false,
  };
}

function sessionEnd(sessionId: string, report: CodexThreadReport, end: NonNullable<CodexThreadReport["end"]>): EventBody {
  return {
    type: "session_end",
    sessionId,
    status: end.status,
    summary: end.summary,
    totalTokens: report.totals ? report.totals.input + report.totals.output : null,
    toolUses: report.toolUses,
    durationMs: end.at && report.startedAt ? end.at.getTime() - report.startedAt.getTime() : null,
    model: report.model,
  };
}

// Codex gives a sub-agent no short description, only the message it was spawned with: its first line, cut.
function descriptionOf(prompt: string | null): string {
  const firstLine = prompt?.split("\n").map((line) => line.trim()).find((line) => line !== "") ?? "";

  return firstLine.length > MAX_DESCRIPTION_CHARS ? `${firstLine.slice(0, MAX_DESCRIPTION_CHARS)}…` : firstLine;
}
