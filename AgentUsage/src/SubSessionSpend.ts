import type { PriceBook } from "./PriceBook";
import type { SubSessionProgress } from "./models/SubSessionProgress";

// What running sub-agents have spent since the usage last caught up, estimated from their progress: the SDK books a
// sub-agent's tokens only at a result, so a 66-minute planner of run 7006 (2026-11-19) passed its run's $30 budget unseen.
// Each turn re-reads the context (cache read); what the context grew by was written and, mostly, generated (output and
// cache write). On run 7006's planner this gave $32 against the $29.50 it cost: a little over, as a guard should be.
export class SubSessionSpend {
  private readonly lastSeen = new Map<string, SubSessionProgress>();
  private spentUsd = 0;

  constructor(private readonly prices: PriceBook, private readonly fallbackModel: string) {}

  get costUsd(): number {
    return this.spentUsd;
  }

  /** Adds what a sub-agent spent since its last progress, priced at its model (the run's own until a reply names one). */
  progress(sessionId: string, model: string | null, current: SubSessionProgress): void {
    const last = this.lastSeen.get(sessionId) ?? { totalTokens: 0, toolUses: 0 };
    const turns = Math.max(0, current.toolUses - last.toolUses);
    const growth = Math.max(0, current.totalTokens - last.totalTokens);
    const tokens = { inputTokens: 0, outputTokens: growth, cacheReadTokens: turns * current.totalTokens, cacheWriteTokens: growth };

    this.lastSeen.set(sessionId, current);
    this.spentUsd += this.prices.cost(model ?? this.fallbackModel, tokens, new Date()).costUsd;
  }

  /** The usage caught up (a result's correction holds every sub-agent's tokens so far): the estimate starts again from
   *  each sub-agent's current progress. */
  settle(): void {
    this.spentUsd = 0;
  }

  /** An SDK result mid-run (a background sub-agent's) booked usage the estimate may already hold: that much leaves the
   *  estimate, so the per-run figure and the recorded cost never count it twice. Sub-agents still running keep the rest. */
  book(bookedUsd: number): void {
    this.spentUsd = Math.max(0, this.spentUsd - bookedUsd);
  }
}
