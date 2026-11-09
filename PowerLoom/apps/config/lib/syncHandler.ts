import { SYNC_HANDLERS, type SyncHandler } from "@powerloom/core/src/models/SyncHandlers";

// Who handles a vault's sync (user decision 2026-11-09): Management creates agent tasks, Flow raises trigger events for the
// flows. Flow is offered only where the Flow app is installed (its address is set), so a vault that already chose it keeps it
// in the list.
export const HANDLER_LABELS: Record<SyncHandler, string> = { management: "Management", flow: "Flow" };

export function handlerChoices(current: SyncHandler, flowInstalled: boolean): SyncHandler[] {
  return SYNC_HANDLERS.filter((handler) => handler !== "flow" || flowInstalled || current === "flow");
}

// Why the choice can't be saved, or null.
export function handlerProblem(handler: string, flowInstalled: boolean): string | null {
  if (!(SYNC_HANDLERS as readonly string[]).includes(handler)) {
    return `${handler} isn't a handler: Management or Flow.`;
  }

  return handler === "flow" && !flowInstalled ? "The Flow app isn't installed, so it can't handle a sync." : null;
}
