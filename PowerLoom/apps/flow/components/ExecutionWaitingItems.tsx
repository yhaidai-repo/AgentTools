import { ItemList, Panel } from "@powerloom/ui";
import { factRowsOf, waitingRowsOf } from "@/lib/executionWaiting";
import { itemListHrefs } from "@/lib/itemListHrefs";
import type { ExecutionView } from "@/lib/views";

// Every open question and human task a running execution's steps wait for, each linked to its page, in the item list the PBI page
// shows, then the facts to confirm, which block nothing and are not counted; nothing while there are none of either.
export function ExecutionWaitingItems({ execution }: { execution: ExecutionView }) {
  const waiting = waitingRowsOf(execution);
  const facts = factRowsOf(execution);

  if (waiting.length === 0 && facts.length === 0) {
    return null;
  }

  return <Panel title={waiting.length > 0 ? "Waiting on you" : "Facts to confirm"} aside={waiting.length > 0 ? <small>{waiting.length}</small> : undefined}><ItemList items={[...waiting, ...facts]} empty="" hrefs={itemListHrefs} /></Panel>;
}
