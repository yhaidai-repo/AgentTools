// Which app handles each of a vault's syncs (user decision 2026-11-09): Management keeps today's behaviour (the sync
// queues agent tasks), Flow gets the sync's events for the flows that listen to them (a flow's `trigger`).
export const SYNC_HANDLERS = ["management", "flow"] as const;

export type SyncHandler = typeof SYNC_HANDLERS[number];

/** The ADO sync (new bugs, new ADO Tasks) and the pull request sync, each with its own handler. */
export interface SyncHandlers {
  ado: SyncHandler;
  pr: SyncHandler;
}
