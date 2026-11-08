import type { FailureImpact } from "@powerloom/db";

// What the agent said went wrong in a run (report_failure) and what it did about it.
export interface RunFailureReportView {
  id: number;
  tool: string | null;
  target: string;
  saw: string;
  kind: string;
  workaround: string;
  instead: string | null;
  impact: FailureImpact;
}
