import { NON_TASK_KINDS } from "@powerloom/core";
import { localItem } from "@powerloom/db";
import { and, desc, eq, like, notInArray, or, sql } from "drizzle-orm";
import { getDb } from "./db";

// What a flow can run for (the Run popover): a flow runs tasks only (plan AB), so the vault's open agent tasks that no
// execution holds, the ones a task target accepts, and a task blocked for a flow whose start was refused (data.forFlow).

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
    .where(and(eq(localItem.vault, vault), or(eq(localItem.status, "open"), sql`${localItem.status} = 'blocked' and ${localItem.data}->>'forFlow' is not null`), like(localItem.assignee, "agent:%"), sql`coalesce(${localItem.data}->>'flowExecutionId', '') = ''`, notInArray(localItem.kind, [...NON_TASK_KINDS])))
    .orderBy(desc(localItem.updatedAt), desc(localItem.id))
    .limit(TASK_LIMIT);

  return { tasks };
}
