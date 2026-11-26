import type { RunCostFacts } from "../models/RunCostFacts";
import { formatUsd } from "./format";

// The note under a run's cost: why it is an estimate (KI-029: a budget abort counts the running sub-agents the usage never
// booked), or what the provider reported.
export function runCostNote(usage: RunCostFacts): string | undefined {
  if (typeof usage.bookedCostUsd === "number") {
    return subSessionEstimateNote(usage.costUsd, usage.bookedCostUsd);
  }

  if (usage.accountingComplete === false) {
    return "Final usage is missing: counted at the tokens it used";
  }

  return usage.providerCostUsd !== null ? `provider ${formatUsd(usage.providerCostUsd)}` : undefined;
}

function subSessionEstimateNote(costUsd: number, bookedUsd: number): string {
  const estimatedUsd = Math.max(0, costUsd - bookedUsd);

  return `Stopped at its per-run budget: includes ≈ ${formatUsd(estimatedUsd)} estimated for running sub-agents (${formatUsd(bookedUsd)} booked)`;
}
