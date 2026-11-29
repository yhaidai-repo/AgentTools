/** Marks the question about a partial result (`data.partialResult`): PowerLoom applies its answer to the task. */
export interface PartialResultMark {
  runId: number;
  /** What the task is blocked with when the question closes without a choice. */
  blockReason: string;
}
