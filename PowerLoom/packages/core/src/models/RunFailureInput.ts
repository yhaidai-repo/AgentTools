import type { FailureImpact, FailureKind, FailureWorkaround } from "@powerloom/db";

// What failure.report takes from a run's agent; who reported it comes from the run.
export interface RunFailureInput {
  kind: FailureKind;
  tool?: string;
  target: string;
  saw: string;
  workaround: FailureWorkaround;
  instead?: string;
  impact: FailureImpact;
}
