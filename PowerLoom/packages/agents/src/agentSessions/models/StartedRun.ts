import type { WorkerRunReport } from "./WorkerRunReport";

// A worker's run that started: how it ended, what it cost and its answer, if any.
export type StartedRun = Extract<WorkerRunReport, { started: true }>;
