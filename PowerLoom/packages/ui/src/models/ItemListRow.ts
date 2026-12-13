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
  /** A fact proposal (core's isFactProposal), for a row whose `data` was not read; left out when not. */
  isFactProposal?: boolean;
  /** A worker's hand-off question the flow's Coordinator decides (core's isCoordinatorHandOff); left out when not. */
  isCoordinatorHandOff?: boolean;
}
