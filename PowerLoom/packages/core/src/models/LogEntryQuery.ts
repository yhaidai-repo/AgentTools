/** Which recorded warnings and errors to read, newest first. */
export interface LogEntryQuery {
  since: Date;
  /** Only entries that started by then; up to now when left out. */
  until?: Date | null;
  service?: string | null;
  level?: "warn" | "error" | null;
  runId?: number | null;
  taskId?: string | null;
  search?: string | null;
  /** This vault's entries and those about no vault (system-wide ones); every vault's when left out. */
  vault?: string | null;
  limit: number;
}
