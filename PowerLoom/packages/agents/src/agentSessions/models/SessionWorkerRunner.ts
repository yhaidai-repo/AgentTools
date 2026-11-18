import type { WorkerRunReport } from "./WorkerRunReport";
import type { WorkerRunRequest } from "./WorkerRunRequest";

// Runs one worker's sub-run to its end; never throws for a run that goes wrong (the report says how it ended).
export interface SessionWorkerRunner {
  run(request: WorkerRunRequest): Promise<WorkerRunReport>;
}
