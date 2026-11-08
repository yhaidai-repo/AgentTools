import type { BatchOutcome } from "./BatchOutcome";

// One connection, one transaction: what the writer needs of the driver, so the transaction's rules (roll back on an
// error and on a dry run, commit only a script that kept its transaction) are testable without a server. `runBatch`
// rejects with the driver's error when the server refused any statement.
export interface WriteSession {
  begin(): Promise<void>;
  runBatch(text: string): Promise<BatchOutcome>;
  openTransactions(): Promise<number>;
  commit(): Promise<void>;
  rollback(): Promise<void>;
  close(): Promise<void>;
}
