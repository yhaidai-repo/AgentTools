// How a run ended its task (PowerLoom's POST /api/tasks/{id}/end): `reason` is the hold (released, blocked) or the run's error
// (failed); `maxFailures` is the agent's limit of failed attempts (failed only).
export interface EndTaskInput {
  outcome: "done" | "released" | "blocked" | "failed";
  runId?: number | null;
  reason?: string | null;
  maxFailures?: number | null;
}
