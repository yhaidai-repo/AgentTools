export interface DbOptions {
  /** Longest a statement may run, in milliseconds; 0 turns the limit off (migrations, one-off commands). */
  statementTimeoutMs?: number;
}
