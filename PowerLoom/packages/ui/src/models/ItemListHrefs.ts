import type { ItemListRow } from "./ItemListRow";

// Where the item list links to: each app has its own item page and its own flow executions.
export interface ItemListHrefs {
  item: (item: Pick<ItemListRow, "id" | "pbiId">) => string;
  /** An execution's page in the Flow app; empty when there is none: the flow tags then show nothing. */
  execution: (executionId: string) => string;
}
