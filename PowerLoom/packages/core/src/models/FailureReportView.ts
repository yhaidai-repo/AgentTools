/** A reported failure as the tools show it. */
export interface FailureReportView {
  id: string;
  at: Date;
  origin: string;
  agentId: string;
  run: string | null;
  kind: string;
  tool: string | null;
  target: string;
  saw: string;
  workaround: string;
  instead: string | null;
  impact: string;
}
