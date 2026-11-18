import type { ResultDraft } from "./models/ResultDraft";
import type { ResultFormat } from "./models/ResultFormat";

const NEW_REF = /^new:(\d+)$/;

// The result one run recorded with write_result: the latest call counts. It is written with the run's other outputs once
// the run succeeds.
export class RunResult {
  private recorded: ResultDraft | null = null;
  private format: ResultFormat | null = null;

  /** The form a grant puts on the result: every draft recorded after that, a limit stop's too, is stored as the form says. */
  useFormat(format: ResultFormat | null): void {
    this.format = format;
  }

  get latest(): ResultDraft | null {
    return this.recorded;
  }

  /** The run has its result: the generic success rule once every agent ends with write_result. */
  get isWritten(): boolean {
    return this.recorded !== null;
  }

  record(result: ResultDraft): void {
    this.recorded = this.format ? this.format.contain(result) : result;
  }

  /** Once the run's created tasks are written: each new:<n> the result waits for becomes the id written for it. One
   *  without an id is dropped; the hand-off it named makes the task wait on its own (settleTask). */
  resolveCreated(taskIds: readonly string[]): void {
    if (this.recorded) {
      this.recorded = { ...this.recorded, waitingFor: this.recorded.waitingFor.flatMap((ref) => createdId(ref, taskIds)) };
    }
  }
}

function createdId(ref: string, taskIds: readonly string[]): string[] {
  const created = NEW_REF.exec(ref);

  if (!created) {
    return [ref];
  }

  const id = taskIds[Number(created[1]) - 1];

  return id ? [id] : [];
}
