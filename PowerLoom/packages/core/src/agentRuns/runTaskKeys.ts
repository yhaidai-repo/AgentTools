import { localItem, type PowerLoomDb } from "@powerloom/db";
import { and, eq, inArray } from "drizzle-orm";
import type { RunTaskKey } from "../models/RunTaskKey";

// The tasks of the runs ticked for "Re-run selected": only the columns Re-run needs.
export function loadRunTaskKeys(db: PowerLoomDb, ids: string[], vault: string): Promise<RunTaskKey[]> {
  return db.select({ id: localItem.id, pbiId: localItem.pbiId }).from(localItem).where(and(inArray(localItem.id, ids), eq(localItem.vault, vault)));
}
