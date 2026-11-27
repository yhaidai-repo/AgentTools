import type { EstimateDraft } from "./EstimateDraft";

// A recorded estimate that isn't written yet.
export interface PendingEstimate {
  draft: EstimateDraft;
  /** Which record_estimate call of the run it came from, counted from 1. */
  revision: number;
  /** Its commit step: a continued run that records the same calls again writes nothing twice. */
  stepKey: string;
}
