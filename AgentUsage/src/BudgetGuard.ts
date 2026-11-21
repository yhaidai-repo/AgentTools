import { budgetDayStart } from "./budgetDay";
import { BudgetReservations, SHARED_BUDGET_RESERVATIONS, matchesLabels, type BudgetReservation } from "./BudgetReservations";
import type { BudgetDecision } from "./models/BudgetDecision";
import type { BudgetPolicy } from "./models/BudgetPolicy";
import type { DailyBudget } from "./models/DailyBudget";
import type { DailyBudgetSnapshot } from "./models/DailyBudgetSnapshot";
import type { UsageLabels } from "./models/UsageLabels";
import type { UsageStore } from "./models/UsageStore";

// A start that holds its share: `reservation` is null when the start was refused.
export interface ReservedStart extends BudgetDecision {
  reservation: BudgetReservation | null;
}

// Before a run: are today's daily budgets still open? During a run: is the per-run budget used up?
// Enforcement is the caller's: it aborts the run (e.g. through the runtime's abort signal) when told to.
// Runs in progress count too: what they reserved at their start (`reserve`) is spent until they settle, so parallel
// runs can't all pass a check that only one of them fits.
export class BudgetGuard {
  constructor(
    private readonly policy: BudgetPolicy,
    private readonly store: UsageStore,
    private readonly reservations: BudgetReservations = SHARED_BUDGET_RESERVATIONS,
  ) {}

  async canStart(labels: UsageLabels, now = new Date()): Promise<BudgetDecision> {
    const dailies = await this.snapshot(labels, now);
    const decisions = dailies.map((daily) => this.checkDaily(daily));

    return decisions.find((decision) => !decision.allowed) ?? { allowed: true, reason: null };
  }

  /** Today's daily budgets that apply to `labels`, read as `canStart` reads them; a read only, it never reserves or releases. */
  snapshot(labels: UsageLabels, now = new Date()): Promise<DailyBudgetSnapshot[]> {
    const applicable = this.policy.daily.filter((budget) => matchesLabels(labels, budget.match));
    const dayStart = budgetDayStart(now);

    return Promise.all(applicable.map((budget) => this.readDaily(budget, dayStart)));
  }

  // `canStart` plus a reservation of `amountUsd` (the run's expected cost, e.g. its per-run budget) that counts
  // against the daily budgets until the caller releases it, after the run's cost is in the store. Decisions are
  // taken one at a time, so two runs starting together see each other's reservation.
  reserve(labels: UsageLabels, amountUsd: number, now = new Date()): Promise<ReservedStart> {
    return this.reservations.serialize(async () => {
      const decision = await this.canStart(labels, now);

      return { ...decision, reservation: decision.allowed ? this.reservations.add(labels, amountUsd) : null };
    });
  }

  isRunOverBudget(costUsd: number): boolean {
    return this.policy.perRunUsd !== null && costUsd > this.policy.perRunUsd;
  }

  private async readDaily(budget: DailyBudget, dayStart: Date): Promise<DailyBudgetSnapshot> {
    const spentUsd = await this.store.costSince(dayStart, budget.match);
    const reservedUsd = this.reservations.reservedFor(budget.match);

    return { match: budget.match, limitUsd: budget.limitUsd, spentUsd, reservedUsd, remainingUsd: budget.limitUsd - spentUsd - reservedUsd };
  }

  private checkDaily(daily: DailyBudgetSnapshot): BudgetDecision {
    const scope = Object.keys(daily.match).length > 0 ? JSON.stringify(daily.match) : "all runs";
    const held = daily.reservedUsd > 0 ? ` plus $${daily.reservedUsd.toFixed(4)} reserved by runs in progress` : "";

    return daily.spentUsd + daily.reservedUsd < daily.limitUsd
      ? { allowed: true, reason: null }
      : { allowed: false, reason: `Daily budget reached for ${scope}: $${daily.spentUsd.toFixed(4)}${held} of $${daily.limitUsd.toFixed(2)}` };
  }
}
