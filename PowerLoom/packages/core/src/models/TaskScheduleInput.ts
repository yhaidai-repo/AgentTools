// A schedule by task type: on its cron it creates the described task for any agent taking the type, once until done.
export interface TaskScheduleInput {
  /** Null for a new schedule. */
  id: number | null;
  name: string;
  vault: string;
  cron: string;
  /** The IANA zone the cron is read in; null: a new schedule is read in the PC's zone, a saved one keeps its own. */
  timeZone: string | null;
  enabled: boolean;
  taskType: string;
  description: string | null;
  pbi: string | null;
  repos: string[];
}
