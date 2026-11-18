// The groups the Tasks page's All tab sorts its entries into, in the order it lists them.
export const TASK_GROUPS = ["you", "working", "waiting", "done", "stopped"] as const;

export type TaskGroup = typeof TASK_GROUPS[number];
