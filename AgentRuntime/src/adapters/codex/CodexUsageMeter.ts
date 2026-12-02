import type { EventBody } from "../../EventSequence";
import type { CodexRollouts } from "./CodexRollouts";
import type { CodexThreadReport } from "./models/CodexThreadReport";
import type { CodexThreadTotals } from "./models/CodexThreadTotals";
import type { CodexTokenTotals } from "./models/CodexTokenTotals";
import { addTotals, equalTotals, validTotals } from "./settledUsage";

const NONE: CodexTokenTotals = { input: 0, cachedInput: 0, output: 0 };

// Codex reports a turn's tokens only when the turn completes, and a run that is cut off (turn limit, time, Stop, budget)
// never completes it: such a run reported no tokens, and the budget never saw a Codex run's spend while it ran. The
// thread's rollout keeps running totals (token_count), so the meter reports what was used since its last report, after
// each tool call or message and once more at the end. A resumed thread's earlier runs are the baseline, not this run's.
// Usage is optional: a rollout that is missing or unreadable reports nothing, and the turn's own usage counts instead.
// Each thread's tokens are reported apart: a sub-agent's under its session (CodexSubSessions), at its own model.
export class CodexUsageMeter {
  private path: string | null = null;
  private reported: CodexTokenTotals = NONE;
  private readonly reportedOfThread = new Map<string, CodexTokenTotals>();
  private hasReported = false;
  private isOff = false;
  private baselineKnown = true;
  private monotonic = true;

  constructor(private readonly rollouts: CodexRollouts, private readonly model: string) {}

  /** A resumed thread: what it had used before this run isn't this run's. */
  async begin(resumedThread: string | null): Promise<void> {
    const threads = resumedThread ? await this.threads(resumedThread) : [];
    const baseline = threads ? sumOf(threads) : null;
    this.baselineKnown = baseline !== null && validTotals(baseline);
    this.reported = this.baselineKnown ? baseline! : NONE;
    this.remember(this.baselineKnown ? threads! : []);
  }

  /** What the thread and its sub-agents used since the last report, as usage events (one per thread that used any); none
   *  when nothing new is in the rollouts. */
  async usage(threadId: string | null): Promise<EventBody[]> {
    const threads = this.isOff || !threadId ? null : await this.threads(threadId);
    const totals = threads ? sumOf(threads) : null;

    if (totals && (!validTotals(totals) || isBehind(totals, this.reported) || threads!.some((thread) => isBehind(thread.totals, this.reportedOf(thread))))) {
      this.monotonic = false;
      return [];
    }

    if (!totals || (totals.input <= this.reported.input && totals.output <= this.reported.output)) {
      return [];
    }

    const used = threads!.map((thread) => this.usedSince(thread)).filter((event): event is EventBody => event !== null);

    this.reported = totals;
    this.remember(threads!);
    this.hasReported = true;

    return used;
  }

  /** At a completed turn: the rollout's remainder once the meter reports, otherwise the turn's own usage (and the meter
   *  stops, so nothing counts twice). */
  async atTurnEnd(threadId: string | null, turnUsage: EventBody[]): Promise<EventBody[]> {
    const metered = await this.usage(threadId);

    if (this.hasReported) {
      return metered;
    }

    this.isOff = true;

    return turnUsage;
  }

  async settledAtTurnLimit(threadId: string | null): Promise<boolean> {
    if (!threadId || !this.baselineKnown || !this.monotonic || !this.hasReported || this.isOff) return false;
    const totals = await this.rollouts.settledTotals(threadId);
    return totals !== null && equalTotals(totals, this.reported);
  }

  private usedSince(thread: CodexThreadTotals): EventBody | null {
    const last = this.reportedOf(thread);
    const used = { input: thread.totals.input - last.input, cachedInput: Math.max(0, thread.totals.cachedInput - last.cachedInput), output: Math.max(0, thread.totals.output - last.output) };

    if (used.input <= 0 && used.output <= 0) {
      return null;
    }

    const usage: EventBody = { type: "usage", model: thread.model, inputTokens: Math.max(0, used.input - used.cachedInput), outputTokens: used.output, cacheReadTokens: used.cachedInput, cacheWriteTokens: 0 };

    return thread.sessionId ? { ...usage, sessionId: thread.sessionId } : usage;
  }

  private reportedOf(thread: CodexThreadTotals): CodexTokenTotals {
    return this.reportedOfThread.get(thread.threadId) ?? NONE;
  }

  private remember(threads: CodexThreadTotals[]): void {
    threads.forEach((thread) => this.reportedOfThread.set(thread.threadId, thread.totals));
  }

  // The thread's own totals and those of the sub-agents it spawned: each sub-agent is a thread of its own, and a run's
  // budget has to see what they spend too. Null when the thread's own rollout has none.
  private async threads(threadId: string): Promise<CodexThreadTotals[] | null> {
    this.path = this.path ?? (await this.rollouts.findThread(threadId));

    const own = this.path ? await this.rollouts.latestTotals(this.path) : null;

    return own && this.path ? [{ threadId, sessionId: null, model: this.model, totals: own }, ...await this.spawnedThreads(threadId, this.path)] : null;
  }

  private async spawnedThreads(threadId: string, rollout: string): Promise<CodexThreadTotals[]> {
    const spawned = await this.rollouts.findSpawnedThreads(threadId, rollout);
    const reports = await Promise.all(spawned.map((thread) => this.rollouts.threadReport(thread.path)));

    return spawned.flatMap((thread, index) => this.spawnedTotals(thread.link.id, reports[index]));
  }

  private spawnedTotals(threadId: string, report: CodexThreadReport | null): CodexThreadTotals[] {
    return report?.totals ? [{ threadId, sessionId: threadId, model: report.model ?? this.model, totals: report.totals }] : [];
  }
}

function sumOf(threads: CodexThreadTotals[]): CodexTokenTotals {
  return addTotals(NONE, threads.map((thread) => thread.totals));
}

// Totals that went back since the last report, or whose new cached tokens exceed the new input: not a running count.
function isBehind(totals: CodexTokenTotals, reported: CodexTokenTotals): boolean {
  return totals.input < reported.input || totals.cachedInput < reported.cachedInput || totals.output < reported.output || totals.cachedInput - reported.cachedInput > totals.input - reported.input;
}
