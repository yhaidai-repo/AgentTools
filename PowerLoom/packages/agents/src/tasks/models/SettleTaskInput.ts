// How a committed run leaves its task that is still in progress (PowerLoom's POST /api/tasks/{id}/settle): `ids` are the items to
// wait for (wait, budget) or the ones closed already (release). A partial result with nothing to wait for names none and says
// how many came in a row (rerun: the task runs once more; partial: only the count is kept).
export interface SettleTaskInput {
  kind: "wait" | "release" | "budget" | "rerun" | "partial";
  ids: string[];
  runId?: number | null;
  reason?: string | null;
  partialResults?: number;
}
