import { bug, type PowerLoomDb } from "@powerloom/db";
import { eq } from "drizzle-orm";
import type { BugInfo } from "../models/BugInfo";

// Bugs are prepared without the user (user decision 2026-10-09): PowerLoom prepares a new or changed one after the
// sync that brought it. PBIs stay manual.

export async function readBug(db: PowerLoomDb, workItemId: number): Promise<BugInfo | null> {
  const [row] = await db
    .select({ source: bug.source, foundIn: bug.foundIn, reportedBy: bug.reportedBy, createdAt: bug.createdAt })
    .from(bug)
    .where(eq(bug.workItemId, workItemId));

  return row ?? null;
}
