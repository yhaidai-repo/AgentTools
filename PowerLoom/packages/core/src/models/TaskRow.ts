import type { localItem } from "@powerloom/db";
import type { TaskListData } from "./TaskListData";

// A Tasks page row: the local item as the list shows it, with every run that worked on it, newest first (questions and findings have none).
// The list doesn't load the texts (`body`, `resolution`); `data` holds only the keys it reads.
export type TaskRow = Omit<typeof localItem.$inferSelect, "body" | "resolution" | "data"> & {
  data: TaskListData;
  runs: { id: number; outcome: string }[];
  /** The newest start or end of one of its runs; null without runs. */
  lastRunAt?: string | null;
  inFinishedExecution?: boolean;
};
