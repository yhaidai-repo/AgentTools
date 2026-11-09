import type { SyncHandler } from "@powerloom/core/src/models/SyncHandlers";
import { HANDLER_LABELS, handlerChoices } from "@/lib/syncHandler";

// "Handled by" in a sync's card: Management creates agent tasks, Flow raises trigger events (the flows that name them start).
export function HandledByField({ handler, flowInstalled }: { handler: SyncHandler; flowInstalled: boolean }) {
  return (
    <label className="field">
      <span>Handled by<small>Management creates agent tasks, Flow raises trigger events</small></span>
      <select name="handler" defaultValue={handler}>
        {handlerChoices(handler, flowInstalled).map((choice) => <option key={choice} value={choice}>{HANDLER_LABELS[choice]}</option>)}
      </select>
    </label>
  );
}
