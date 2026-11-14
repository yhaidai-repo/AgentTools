// What New task with a flow came to: the execution that runs it, or why not, with the task when it exists (blocked for the flow).
export type CreateAndRunResult = { ok: true; executionId: string } | { ok: false; message: string; taskId: string | null };
