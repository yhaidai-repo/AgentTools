import type { PowerLoomDb } from "@powerloom/db";
import { SYNC_HANDLERS, type SyncHandler, type SyncHandlers } from "./models/SyncHandlers";
import { readValue, saveValue, vaultSettingKey } from "./settings";

// The keys `vault:<name>:syncHandler:ado` and `vault:<name>:syncHandler:pr` hold a JSON string, "management" or "flow"; the
// backend's syncs read them (VaultSyncHandlers) and its API saves them. A vault that never chose is handled by Management.
const SYNCS = ["ado", "pr"] as const;

type Sync = typeof SYNCS[number];

const keyOf = (vault: string, sync: Sync) => vaultSettingKey(vault, `syncHandler:${sync}`);

async function readHandler(db: PowerLoomDb, vault: string, sync: Sync): Promise<SyncHandler> {
  const stored = await readValue<string>(db, keyOf(vault, sync));

  return (SYNC_HANDLERS as readonly string[]).includes(stored ?? "") ? (stored as SyncHandler) : "management";
}

export async function readSyncHandlers(db: PowerLoomDb, vault: string): Promise<SyncHandlers> {
  return { ado: await readHandler(db, vault, "ado"), pr: await readHandler(db, vault, "pr") };
}

/** Saves the syncs given; a sync left out keeps its handler. The handlers as they are now. */
export async function saveSyncHandlers(db: PowerLoomDb, vault: string, handlers: Partial<SyncHandlers>): Promise<SyncHandlers> {
  for (const sync of SYNCS) {
    const handler = handlers[sync];

    if (handler) await saveValue(db, keyOf(vault, sync), handler);
  }

  return readSyncHandlers(db, vault);
}
