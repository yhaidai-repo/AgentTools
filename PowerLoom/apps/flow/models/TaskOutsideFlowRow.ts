// A task no flow touched as the Tasks page's query returns it.
export interface TaskOutsideFlowRow {
  id: string;
  kind: string;
  title: string;
  status: string;
  assignee: string;
  /** Why the dispatcher has not started an agent task yet (core's taskBucket reads it). */
  heldBy: string[];
  updatedAt: Date;
  lastRunAt: string | null;
}
