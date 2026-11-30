/** The latest top-level run of a step's task: how its result ended and the result's first line; both null while it has none. */
export interface StepResult {
  runId: number;
  resultStatus: string | null;
  firstLine: string | null;
}
