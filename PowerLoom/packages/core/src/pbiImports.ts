import { pbiImport, type PowerLoomDb } from "@powerloom/db";
import { asc, eq, max } from "drizzle-orm";
import type { ImportSourceActivity } from "./models/ImportSourceActivity";

// A source that sent nothing for this long gets a warning in Settings (assumption, 2026-10-02).
const SOURCE_QUIET_MS = 24 * 60 * 60 * 1000;

export async function readImportSourceActivity(db: PowerLoomDb, vault: string): Promise<ImportSourceActivity[]> {
  const rows = await db
    .select({ source: pbiImport.source, lastImportAt: max(pbiImport.updatedAt) })
    .from(pbiImport)
    .where(eq(pbiImport.vault, vault))
    .groupBy(pbiImport.source)
    .orderBy(asc(pbiImport.source));

  return rows.map((row) => ({ source: row.source, lastImportAt: row.lastImportAt!, isQuiet: Date.now() - row.lastImportAt!.getTime() > SOURCE_QUIET_MS }));
}
