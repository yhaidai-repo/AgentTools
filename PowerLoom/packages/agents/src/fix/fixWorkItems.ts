import { workItemNumberOf } from "@powerloom/core";
import { workItem, type PowerLoomDb } from "@powerloom/db";
import { and, eq, inArray } from "drizzle-orm";
import type { FixWorkItem } from "./models/FixWorkItem";

// The task's linked work items as PowerLoom has them now (the note carries only their ids): one may have been closed since.
// A work item PowerLoom no longer has is not returned.
export async function loadFixWorkItems(db: PowerLoomDb, vault: string, entryIds: string[]): Promise<FixWorkItem[]> {
  const ids = entryIds.map(workItemNumberOf).filter((id) => id !== null);

  if (ids.length === 0) {
    return [];
  }

  return db
    .select({ adoId: workItem.adoId, type: workItem.type, title: workItem.title, adoState: workItem.adoState, pipelineStatus: workItem.pipelineStatus, descriptionMd: workItem.descriptionMd, acceptanceCriteriaMd: workItem.acceptanceCriteriaMd })
    .from(workItem)
    .where(and(eq(workItem.vault, vault), inArray(workItem.adoId, ids)));
}
