import type { AgentEvent, ResultEvent } from "@agenttools/runtime";
import type { BudgetGuard, SubSessionSpend, UsageTracker } from "@agenttools/usage";
import type { ToolCallLogger } from "./ToolCallLogger";

type Record = (entry: { type: string; [field: string]: unknown }) => Promise<void>;

// Watches one run's agent events: traces them, logs every tool call, adds usage, and aborts when the per-run budget is
// used up or the user stops the run.
export class RunObserver {
  readonly abort = new AbortController();
  private result: ResultEvent | null = null;
  private resetsAt: Date | null = null;
  private wasAbortedForBudget = false;
  private wasStoppedByUser = false;

  constructor(
    private readonly tracker: UsageTracker,
    private readonly guard: BudgetGuard,
    private readonly record: Record,
    private readonly tools: ToolCallLogger,
    /** What the run's agent sessions cost: counted with its own cost against the per-run budget. */
    private readonly sessionUsd: () => number = () => 0,
    /** What running sub-agents spent that the usage hasn't booked yet: counted too, so a long sub-agent can't pass the
     *  budget unseen. Null: only booked usage counts. */
    private readonly subSessions: SubSessionSpend | null = null,
  ) {}

  get resultEvent(): ResultEvent | null {
    return this.result;
  }

  get rateLimitResetsAt(): Date | null {
    return this.resetsAt ?? this.result?.resetsAt ?? null;
  }

  get isBudgetAbort(): boolean {
    return this.wasAbortedForBudget;
  }

  get isUserStop(): boolean {
    return this.wasStoppedByUser;
  }

  /** What the run has spent so far, as its per-run budget counts it: booked usage, its agent sessions, running sub-agents. */
  get spentUsd(): number {
    return this.tracker.costUsd + this.sessionUsd() + (this.subSessions?.costUsd ?? 0);
  }

  /** A budget abort ends running sub-agents before the SDK books their tokens: what the guard estimated for them, so the run
   *  records the figure that stopped it, less what corrections booked of it since. Zero for every other run. */
  get unbookedSubSessionUsd(): number {
    if (!this.wasAbortedForBudget) {
      return 0;
    }

    return this.subSessions?.costUsd ?? 0;
  }

  /** Stop on the run page: the runtime ends the run as aborted. */
  stopByUser(): void {
    if (this.abort.signal.aborted) {
      return;
    }

    this.wasStoppedByUser = true;
    this.abort.abort("stopped");
  }

  async observe(event: AgentEvent): Promise<void> {
    const { runId, seq, at, ...body } = event;

    await this.record(body);
    await this.tools.observe(event);

    switch (event.type) {
      case "usage":
        this.addUsage(event);
        break;
      case "session_progress":
        this.addProgress(event);
        break;
      case "rate_limit":
        this.tracker.addSubscription(event.windows ?? []);
        this.resetsAt = event.status === "rejected" ? event.resetsAt : this.resetsAt;
        break;
      case "result":
        this.result = event;
        this.settleUnlessBudgetAbort();
        break;
      default:
        break;
    }
  }

  private addUsage(event: Extract<AgentEvent, { type: "usage" }>): void {
    const bookedBefore = this.tracker.costUsd;

    this.tracker.add(event);

    if (event.correction) {
      this.subSessions?.book(this.tracker.costUsd - bookedBefore);
    }

    this.stopWhenOverBudget();
  }

  // The runtime closes every run with a result, also one it ends after an abort; that closing result books nothing, so
  // a budget abort keeps the running sub-agents' estimate for the run's record (KI-029). Corrections already took out
  // what the SDK did book.
  private settleUnlessBudgetAbort(): void {
    if (this.wasAbortedForBudget) {
      return;
    }

    this.subSessions?.settle();
  }

  // After a budget abort the estimate stays the guard's figure that stopped the run: what sub-agents report while they
  // wind down isn't added to the run's record (KI-029).
  private addProgress(event: Extract<AgentEvent, { type: "session_progress" }>): void {
    if (this.wasAbortedForBudget) {
      return;
    }

    this.subSessions?.progress(event.sessionId, event.model ?? null, { totalTokens: event.totalTokens, toolUses: event.toolUses });
    this.stopWhenOverBudget();
  }

  private stopWhenOverBudget(): void {
    if (this.guard.isRunOverBudget(this.spentUsd) && !this.abort.signal.aborted) {
      this.wasAbortedForBudget = true;
      this.abort.abort("budget-exceeded");
    }
  }
}
