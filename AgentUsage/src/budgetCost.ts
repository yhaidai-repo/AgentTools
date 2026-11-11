import type { UsageRecord } from "./models/UsageRecord";

// What a record counts for in a budget. A run with a provider total counts at its cost. A run without one (stopped before
// the final usage came back, or before its first token count) counts at what its tokens cost by the price book, or at its
// human-authorized reservation if that is larger, or at $0 with neither: an estimate, so no single run can make the
// period unverifiable or hold every agent.
export function budgetCost(record: Pick<UsageRecord, "costUsd" | "accountingComplete" | "budgetReservationUsd">): number {
  if (record.accountingComplete !== false) {
    return record.costUsd;
  }

  return Math.max(record.costUsd, reservation(record.budgetReservationUsd));
}

function reservation(amount: number | null | undefined): number {
  return typeof amount === "number" && Number.isFinite(amount) && amount > 0 ? amount : 0;
}
