import type { FinishInfo } from "./models/FinishInfo";
import type { ModelUsage } from "./models/ModelUsage";
import type { TokenTotals } from "./models/TokenTotals";
import type { UsageEvent } from "./models/UsageEvent";
import type { UsageLabels } from "./models/UsageLabels";
import type { UsageRecord } from "./models/UsageRecord";
import { baseModel, type PriceBook } from "./PriceBook";
import type { SubscriptionSample } from "./models/SubscriptionSample";
import type { SubscriptionUsage } from "./models/SubscriptionUsage";
import { addSubscriptionSample } from "./subscription";
import { addTokens, emptyTokens } from "./tokens";

// Accumulates one run's usage events into a usage record; cost is fixed with the prices valid at start.
export class UsageTracker {
  private readonly startedAt = new Date();
  // Working time comes from the monotonic clock: it stands still while the machine (or Docker's VM) sleeps, so a run that
  // was paused overnight isn't recorded as running for hours. startedAt / endedAt stay wall-clock times.
  private readonly startedTick = performance.now();
  private readonly perModel = new Map<string, TokenTotals>();
  private readonly subscription = new Map<string, SubscriptionUsage>();

  constructor(
    private readonly runId: string,
    private readonly labels: UsageLabels,
    private readonly prices: PriceBook,
  ) {}

  add(event: UsageEvent): void {
    const model = baseModel(event.model);

    this.perModel.set(model, addTokens(this.perModel.get(model) ?? emptyTokens(), event));
  }

  addSubscription(samples: SubscriptionSample[]): void {
    for (const sample of samples) {
      addSubscriptionSample(this.subscription, sample);
    }
  }

  /** The subscription windows the run saw so far. */
  get subscriptionUsage(): SubscriptionUsage[] {
    return [...this.subscription.values()];
  }

  get costUsd(): number {
    return this.modelUsage().reduce((sum, usage) => sum + usage.costUsd, 0);
  }

  finish(info: FinishInfo): UsageRecord {
    const endedAt = new Date();
    const models = this.modelUsage();
    const tokens = models.reduce<TokenTotals>((sum, usage) => addTokens(sum, usage), emptyTokens());
    const unbookedUsd = Math.max(0, info.unbookedSubSessionUsd ?? 0);
    const hasUnbookedEstimate = unbookedUsd > 0;

    return {
      runId: this.runId,
      labels: this.labels,
      startedAt: this.startedAt,
      endedAt,
      durationMs: Math.round(performance.now() - this.startedTick),
      turns: info.turns,
      outcome: info.outcome,
      error: info.error ?? null,
      ...tokens,
      costUsd: costOf(info.providerCostUsd, this.costUsd, unbookedUsd, info.usageComplete),
      ...(hasUnbookedEstimate ? { bookedCostUsd: this.costUsd } : {}),
      accountingComplete: !hasUnbookedEstimate && (info.usageComplete !== false || (info.refusedBeforeModel === true && hasNoTokens(tokens))),
      providerCostUsd: info.providerCostUsd ?? null,
      models,
      subscription: this.subscriptionUsage,
    };
  }

  private modelUsage(): ModelUsage[] {
    return [...this.perModel].map(([model, tokens]) => ({ model, ...tokens, ...this.prices.cost(model, tokens, this.startedAt) }));
  }
}

// A run's cost is one figure everywhere (the runs list, the run page and the budgets): what the provider reports for a run that ended with
// its final usage, which prices the tokens as it bills them; else what the price book makes of the tokens, plus what running sub-agents
// spent unbooked (a budget abort). The price book's rows are estimates the provider's total corrects: the models' own `costUsd` stay
// the book's, as the per-model breakdown has no provider figure.
function costOf(providerCostUsd: number | null | undefined, bookedUsd: number, unbookedUsd: number, usageComplete: boolean | undefined): number {
  const isProviderFinal = typeof providerCostUsd === "number" && providerCostUsd > 0 && unbookedUsd === 0 && usageComplete !== false;

  return isProviderFinal ? providerCostUsd : bookedUsd + unbookedUsd;
}

function hasNoTokens(tokens: TokenTotals): boolean {
  return tokens.inputTokens === 0 && tokens.outputTokens === 0 && tokens.cacheReadTokens === 0 && tokens.cacheWriteTokens === 0;
}
