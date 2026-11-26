// A flow node that keeps one open task, as a call for it finds it: `openTaskId` is that task, null while the node has none (the
// run's first call for it makes it, and later ones join that).
export interface NodeTaskSlot {
  openTaskId: string | null;
}
