// The runner's parallel runs as they are now (Settings → Agents → Parallel runs): tasks and agent sessions take slots alike,
// and none is free during deployment maintenance or while more run than a lowered limit allows.
export interface ParallelSlotStatus {
  maxParallelRuns: number;
  runningTasks: number;
  sessionRuns: number;
  freeSlots: number;
  maintenance: boolean;
}
