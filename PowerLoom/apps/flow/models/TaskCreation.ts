// What creating a task with its files came to: the new task's id, or why not, with the task when it was created before the refusal.
export type TaskCreation = { ok: true; taskId: string } | { ok: false; message: string; taskId: string | null };
