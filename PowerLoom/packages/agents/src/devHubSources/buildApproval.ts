import { isApproval, reviewAnswers } from "@powerloom/core";
import { localItem, type PowerLoomDb } from "@powerloom/db";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { OutsideResource } from "../models/OutsideResource";

export const APPROVE_BUILD = "Approve";
export const REFUSE_BUILD = "Don't build";
// What status_history records for a close a person made on the web page, and for one an Auto orchestrated flow's Coordinator made in a
// person's place (PowerLoom's CoordinatorResolution: "coordinator:<execution>").
const PERSON = "human";
const COORDINATOR_PREFIX = "coordinator:";
const CLOSED_BY_A_PERSON = ["done", "answered"];

/** The resource an approval task is keyed by (open tasks are reused per resource): this repo at exactly this commit. */
export function buildResource(repo: string, sha: string): OutsideResource {
  return { kind: "localStack", resource: `build of unpushed ${repo}@${sha.slice(0, 12)}`, target: sha };
}

/** Whether a person approved building this commit: the approval task of this vault, repo and sha was closed with the approving choice, and the close that made it done or answered was written by
 *  a person (status_history actor "human": not an auto-answer, not a run). Another commit is another task. In an Auto orchestrated flow its Coordinator stands in for the person (user decision
 *  2026-11-26), but only for the tasks of its own execution: its close counts when `askingTaskId` belongs to the execution the close's actor names. */
export async function isBuildApproved(db: PowerLoomDb, vault: string, repo: string, sha: string, askingTaskId: string | null = null): Promise<boolean> {
  const resource = buildResource(repo, sha);
  const coordinatorOfTask = sql`${COORDINATOR_PREFIX} || (select t.flow_execution_id from local_item t where t.id = ${askingTaskId})`;
  const rows = await db.select({ status: localItem.status, resolution: localItem.resolution }).from(localItem)
    .where(and(eq(localItem.vault, vault), eq(localItem.kind, "human"), inArray(localItem.status, CLOSED_BY_A_PERSON as never), sql`${localItem.data}->'accessRequest'->>'kind' = ${resource.kind}`, sql`${localItem.data}->'accessRequest'->>'resource' = ${resource.resource}`, sql`${localItem.data}->'accessRequest'->>'target' = ${resource.target}`, sql`exists (select 1 from status_history h where h.entity_kind = 'item' and h.entity_id = ${localItem.id} and h.to_status in ('done', 'answered') and (h.actor = ${PERSON} or h.actor = ${coordinatorOfTask}))`));

  return rows.some((row) => isApproval(reviewAnswers(row.resolution).decision));
}
