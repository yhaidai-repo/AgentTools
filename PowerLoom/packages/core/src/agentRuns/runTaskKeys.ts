import { localItem, type PowerLoomDb } from "@powerloom/db";
import { inArray } from "drizzle-orm";
import type { RunTaskKey } from "../models/RunTaskKey";

// The tasks of the runs ticked for "Re-run selected": only the columns Re-run needs.
export function loadRunTaskKeys(db: PowerLoomDb, ids: string[]): Promise<RunTaskKey[]> {
  return db.select({ id: localItem.id, pbiId: localItem.pbiId }).from(localItem).where(inArray(localItem.id, ids));
}
