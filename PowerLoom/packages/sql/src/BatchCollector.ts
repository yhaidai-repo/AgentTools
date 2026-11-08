import { MAX_ROWS } from "./SqlReader";
import type { BatchOutcome } from "./models/BatchOutcome";
import type { SqlRows } from "./models/SqlRows";

// A script can print or select without limit; only this much of one batch is kept for the answer.
const MAX_RESULT_SETS = 10;
const MAX_MESSAGES = 20;

// Gathers what the driver reports while one batch runs. Rows are counted but only the first MAX_ROWS of each result set
// are kept, so a SELECT over a big table can't fill the memory.
export class BatchCollector {
  private readonly rowsAffected: number[] = [];
  private readonly resultSets: SqlRows[] = [];
  private readonly messages: string[] = [];
  private readonly errors: Error[] = [];
  private current: SqlRows | null = null;
  private omittedResultSets = 0;

  startResultSet(columns: { name: string }[]): void {
    if (this.resultSets.length >= MAX_RESULT_SETS) {
      this.omittedResultSets++;
      this.current = null;

      return;
    }

    this.current = { columns: columns.map((column) => column.name), rows: [], truncated: false, moreResultSets: 0 };
    this.resultSets.push(this.current);
  }

  addRow(row: unknown[]): void {
    if (!this.current) {
      return;
    }

    if (this.current.rows.length < MAX_ROWS) {
      this.current.rows.push(row);
    } else {
      this.current.truncated = true;
    }
  }

  addRowsAffected(count: number): void {
    this.rowsAffected.push(count);
  }

  addMessage(message: string): void {
    if (this.messages.length < MAX_MESSAGES) {
      this.messages.push(message);
    }
  }

  addError(error: Error): void {
    if (!this.errors.includes(error)) {
      this.errors.push(error);
    }
  }

  // The batch's outcome, or the server's error: the last one thrown, the earlier ones in precedingErrors where the
  // reader's failure text looks for them.
  outcome(): BatchOutcome {
    if (this.errors.length > 0) {
      throw this.failure();
    }

    return { rowsAffected: this.rowsAffected, resultSets: this.resultSets, omittedResultSets: this.omittedResultSets, messages: this.messages };
  }

  private failure(): Error {
    const last = this.errors[this.errors.length - 1];
    const preceding = (last as { precedingErrors?: Error[] }).precedingErrors ?? [];

    return Object.assign(last, { precedingErrors: [...preceding, ...this.errors.slice(0, -1)] });
  }
}
