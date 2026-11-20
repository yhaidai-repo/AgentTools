// How a committed run leaves its task that is still in progress (PowerLoom's POST /api/tasks/{id}/settle): `ids` are the items to
// wait for (wait, budget) or the ones closed already (release).
export interface SettleTaskInput {
  kind: "wait" | "release" | "budget";
  ids: string[];
  runId?: number | null;
  reason?: string | null;
}
