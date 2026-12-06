import { ItemList, Panel } from "@powerloom/ui";
import { waitingRowsOf } from "@/lib/executionWaiting";
import { itemListHrefs } from "@/lib/itemListHrefs";
import type { ExecutionView } from "@/lib/views";

// Every open question and human task a running execution's steps wait for, each linked to its page, in the item list the PBI page
// shows; nothing while it waits for none.
export function ExecutionWaitingItems({ execution }: { execution: ExecutionView }) {
  const rows = waitingRowsOf(execution);

  if (rows.length === 0) {
    return null;
  }

  return <Panel title="Waiting on you" aside={<small>{rows.length}</small>}><ItemList items={rows} empty="" hrefs={itemListHrefs} /></Panel>;
}
