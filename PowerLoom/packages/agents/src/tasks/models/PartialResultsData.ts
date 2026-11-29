/** A task's `data.partialResults`, which PowerLoom writes: how many runs in a row ended partial with nothing to wait for, and the last of them. */
export interface PartialResultsData {
  runId: number;
  count: number;
}
