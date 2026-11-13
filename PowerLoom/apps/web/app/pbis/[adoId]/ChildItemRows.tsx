import type { ChildItem } from "@powerloom/core";
import { ChildItemRows as SharedChildItemRows } from "@powerloom/ui";

// A PBI's child items in the narrow side column of the Agents tab (the rows are shared with the Flow app's PBI page).
export function ChildItemRows({ items }: { items: ChildItem[] }) {
  return <SharedChildItemRows items={items} hrefOf={(adoId) => `/pbis/${adoId}`} />;
}
