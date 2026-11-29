/** The question a task's second partial result in a row becomes: what is done, and what is missing. */
export interface PartialResultQuestion {
  done: string;
  /** The promised outputs and required hand-offs the run never made: while there are any, the result can't be accepted. */
  undelivered: string[];
  missing: string[];
  /** What the task is blocked with when the question closes without a choice. */
  blockReason: string;
}
