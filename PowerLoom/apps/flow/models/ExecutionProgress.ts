/** How far an execution is: done steps over the steps it reaches, and how many drawn steps are left out of that count. */
export interface ExecutionProgress {
  done: number;
  total: number;
  /** Steps drawn but not counted in `total`: skipped ones, and optional ones no agent called. Left out where nothing is. */
  notCounted?: number;
}
