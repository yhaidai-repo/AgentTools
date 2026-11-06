// A schedule by task type: on its cron it creates the described task for any agent taking the type, once until done. With
// a flow it runs that flow for the new task instead, none while its last execution still runs; the task type is the flow's.
export interface TaskScheduleInput {
  /** Null for a new schedule. */
  id: number | null;
  name: string;
  vault: string;
  cron: string;
  enabled: boolean;
  taskType: string;
  description: string | null;
  acceptanceCriteria: string | null;
  pbi: string | null;
  repos: string[];
  /** The flow each tick runs; null keeps a changed schedule's flow, and a new schedule without one creates tasks. */
  flowId: string | null;
}
