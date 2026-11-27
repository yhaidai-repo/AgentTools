import { commitEstimate } from "./commitEstimate";
import type { EstimateTarget } from "./models/EstimateTarget";
import type { RunEstimate } from "./RunEstimate";

// Writes the run's latest estimate unless it is written already: before a schedule forecast and at the run's end.
export async function commitPendingEstimate(powerloomUrl: string, rootRunId: number, target: EstimateTarget, estimate: RunEstimate, fetcher?: typeof fetch): Promise<void> {
  const pending = estimate.pending;

  if (!pending) {
    return;
  }

  await commitEstimate(powerloomUrl, { rootRunId, stepKey: pending.stepKey }, target, pending.draft, fetcher);
  estimate.markWritten(pending);
}
