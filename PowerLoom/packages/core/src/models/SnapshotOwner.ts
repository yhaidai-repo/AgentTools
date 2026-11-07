// Who a planning or implementation version belongs to: a PBI or, for work without one, the task it started from. Exactly
// one is set (the tables' check), so an owner spreads straight into an insert.
export interface SnapshotOwner {
  pbiId: number | null;
  taskId: string | null;
}
