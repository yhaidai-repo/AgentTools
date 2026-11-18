// What PowerLoom answered a commit step: what each output answered (in order) and the lines it added to the run's outputs.
export interface CommittedOutputs {
  replayed: boolean;
  results: unknown[];
  lines: string[];
}
