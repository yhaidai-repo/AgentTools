import { NON_TASK_KINDS } from "@powerloom/core";
import { localItem } from "@powerloom/db";
import { and, desc, eq, inArray, isNull, like, notInArray, or, sql } from "drizzle-orm";
import { getDb } from "./db";

// What a flow can run for (the Run popover): a flow runs tasks only (plan AB), so the vault's agent tasks that no agent works on
// (open, blocked, done or cancelled: the start reopens them, user decision 2026-11-19) and no active execution holds, the ones a
// task target accepts (FlowRunTargets.ClaimAsync).
const STARTABLE_STATUSES = ["open", "blocked", "done", "cancelled"] as const;

export interface TaskTarget {
  itemId: string;
  title: string;
  kind: string;
  status: string;
  pbiId: number | null;
}

export interface RunTargets {
  tasks: TaskTarget[];
}

const TASK_LIMIT = 200;

export async function loadRunTargets(vault: string): Promise<RunTargets> {
  const tasks = await getDb()
    .select({ itemId: localItem.id, title: localItem.title, kind: localItem.kind, status: localItem.status, pbiId: localItem.pbiId })
    .from(localItem)
    .where(and(eq(localItem.vault, vault), inArray(localItem.status, [...STARTABLE_STATUSES]), like(localItem.assignee, "agent:%"), or(isNull(localItem.flowExecutionId), sql`exists (select 1 from flow_execution held where held.id = ${localItem.flowExecutionId} and held.status in ('done', 'failed', 'cancelled'))`), notInArray(localItem.kind, [...NON_TASK_KINDS])))
    .orderBy(desc(localItem.updatedAt), desc(localItem.id))
    .limit(TASK_LIMIT);

  return { tasks };
}
