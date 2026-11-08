// The Tasks page's status pills: the steps that wait for you, every step, the done ones and the cancelled ones.
export const TASK_PILLS = ["you", "all", "done", "cancelled"] as const;

export type TaskPill = typeof TASK_PILLS[number];
