// What a run's save needs besides the report and the suite it read.
export interface SuiteSaveContext {
  taskId: string;
  runId: number;
  /** What was under test: the result lines name it. */
  build: string;
  /** yyyy-MM-dd, the result lines' date. */
  date: string;
}
