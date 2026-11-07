import type { PlanContent } from "@powerloom/db";

// One stored version of a PBI's or a task's plan, without the inspect snapshot it was read from.
export interface PlanVersion {
  id: number;
  pbiId: number | null;
  taskId: string | null;
  version: number;
  runId: number | null;
  createdAt: Date;
  plan: PlanContent;
}
