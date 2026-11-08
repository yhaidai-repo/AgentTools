import type { TaskActionResult } from "@powerloom/ui";

// What creating a task with its files came to: the new task's id, or the form's refusal to show.
export type TaskCreation = { ok: true; taskId: string } | { ok: false; result: TaskActionResult };
