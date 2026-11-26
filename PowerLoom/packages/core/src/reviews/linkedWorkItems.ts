import { fixTaskWorkItem, localItem, prCommentWorkItem, workItem, type PowerLoomDb } from "@powerloom/db";
import { and, asc, eq, exists, ne, notInArray, sql } from "drizzle-orm";
import type { LinkedWorkItem } from "../models/LinkedWorkItem";
import { workItemEntryId } from "./fixWorkItemIds";
import { FINISHED_ADO_STATES } from "./isFinishedWorkItem";

// The work items the PR's comments link that are still to fix, each with its open holder: `review.createFixTask` takes the ones with none (the
// API's own read, ReviewFixPlans, is the authority).
export async function loadFixableWorkItems(db: PowerLoomDb, vault: string, prId: number): Promise<LinkedWorkItem[]> {
  const linkedByPr = db.select({ id: prCommentWorkItem.workItemId }).from(prCommentWorkItem).where(and(eq(prCommentWorkItem.prId, prId), eq(prCommentWorkItem.workItemId, workItem.adoId)));
  const rows = await db
    .select({ adoId: workItem.adoId, type: workItem.type, title: workItem.title, adoState: workItem.adoState, heldBy: openHolderOf() })
    .from(workItem)
    .where(and(eq(workItem.vault, vault), exists(linkedByPr), ne(workItem.pipelineStatus, "closed"), notInArray(workItem.adoState, FINISHED_ADO_STATES)))
    .orderBy(asc(workItem.adoId));

  return rows.map((row) => ({ id: workItemEntryId(row.adoId), ...row }));
}

// The oldest open fix task that has the work item, as ReviewFixPlans picks it.
function openHolderOf() {
  return sql<string | null>`(select ${localItem.id} from ${fixTaskWorkItem} join ${localItem} on ${localItem.id} = ${fixTaskWorkItem.taskId} where ${fixTaskWorkItem.workItemId} = ${workItem.adoId} and ${localItem.status} in ('open', 'in-progress', 'blocked') order by ${localItem.createdAt} limit 1)`;
}
