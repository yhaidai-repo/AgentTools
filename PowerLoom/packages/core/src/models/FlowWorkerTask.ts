import type { localItem } from "@powerloom/db";

// One task of a worker node of an orchestrated execution (a task its entry called the worker with), with how its latest run ended.
export interface FlowWorkerTask {
  taskId: string;
  /** The worker node the task is for. */
  nodeId: string;
  status: typeof localItem.$inferSelect["status"];
  /** The outcome of the task's latest run; null without a run. */
  latestOutcome: string | null;
}
