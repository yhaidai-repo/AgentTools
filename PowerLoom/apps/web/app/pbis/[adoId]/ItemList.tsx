import { ItemList as SharedItemList } from "@powerloom/ui";
import { flowExecutionUrl } from "@/lib/flowUrl";
import { itemPath } from "@/lib/items";
import type { ItemRow } from "@/lib/pbiDetail";

interface ItemListProps {
  items: ItemRow[];
  empty: string;
  /** Results of the listed tasks (research results); shown inside their task, not as rows of their own. */
  results?: ItemRow[];
}

// A PBI's status rows (shared with the Flow app's PBI page), linking to the web app's item pages.
export function ItemList({ items, empty, results }: ItemListProps) {
  return <SharedItemList items={items} empty={empty} results={results} hrefs={{ item: itemPath, execution: flowExecutionUrl }} />;
}
