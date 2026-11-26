// A task as Re-run needs it: its id and the PBI it belongs to (none for a task outside a PBI).
export interface RunTaskKey {
  id: string;
  pbiId: number | null;
}
