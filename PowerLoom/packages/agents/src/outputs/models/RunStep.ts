// The runner's stable name for a commit step and the run whose commit it belongs to: a retry with the same pair gets the stored answer.
export interface RunStep {
  rootRunId: number;
  stepKey: string;
}
