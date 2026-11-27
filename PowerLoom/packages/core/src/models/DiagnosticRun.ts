/** One of the runs a problem report names. */
export interface DiagnosticRun {
  id: string;
  stage: string;
  outcome: string;
  error: string | null;
  startedAt: Date;
  endedAt: Date | null;
}
