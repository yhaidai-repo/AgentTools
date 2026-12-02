// One task of a GSD plan as `planning inspect` reports it.
export interface PhasePlanTask {
  // Null in plans stored before every task got a name: read it with planTaskName.
  name?: string | null;
  type: string;
  files: string[];
  done: string;
  status: string;
}
