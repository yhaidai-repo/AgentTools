// What a row of a PBI's item list reads of an item.
export interface ItemListRow {
  id: string;
  kind: string;
  status: string;
  assignee: string;
  title: string;
  heldBy: string[];
  data: unknown;
  flowExecutionId: string | null;
  parentId: string | null;
  pbiId: number | null;
}
