import type { localItem } from "@powerloom/db";

// One task of a worker node as Cancel needs it: its PBI (the close endpoint finds an item under its PBI) and where it stands.
export interface ExecutionWorkerTask {
  taskId: string;
  /** Null for a task without a PBI. */
  pbiId: number | null;
  status: typeof localItem.$inferSelect["status"];
}
