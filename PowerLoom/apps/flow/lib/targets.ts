import { RESULT_KINDS, isAdoActive, readAdoSettings } from "@powerloom/core";
import { localItem, workItem } from "@powerloom/db";
import { and, desc, eq, like, notInArray, sql } from "drizzle-orm";
import { getDb } from "./db";

// What a flow can run for (the Run popover): the vault's PBIs (only with active Azure DevOps) and its open agent tasks
// that no execution holds, the ones a task target accepts.

export interface PbiTarget {
  pbiId: number;
  title: string;
  status: string;
  type: string;
}

export interface TaskTarget {
  itemId: string;
  title: string;
  kind: string;
  status: string;
  pbiId: number | null;
}

export interface RunTargets {
  pbis: PbiTarget[];
  tasks: TaskTarget[];
  adoActive: boolean;
}

const PBI_LIMIT = 500;
const TASK_LIMIT = 200;

export async function loadRunTargets(vault: string): Promise<RunTargets> {
  const db = getDb();
  const adoActive = isAdoActive(await readAdoSettings(db, vault));
  const [pbis, tasks] = await Promise.all([
    adoActive ? loadPbis(vault) : [],
    db
      .select({ itemId: localItem.id, title: localItem.title, kind: localItem.kind, status: localItem.status, pbiId: localItem.pbiId })
      .from(localItem)
      .where(and(eq(localItem.vault, vault), eq(localItem.status, "open"), like(localItem.assignee, "agent:%"), sql`coalesce(${localItem.data}->>'flowExecutionId', '') = ''`, notInArray(localItem.kind, RESULT_KINDS)))
      .orderBy(desc(localItem.updatedAt), desc(localItem.id))
      .limit(TASK_LIMIT),
  ]);

  return { pbis, tasks, adoActive };
}

function loadPbis(vault: string): Promise<PbiTarget[]> {
  return getDb()
    .select({ pbiId: workItem.adoId, title: workItem.title, status: workItem.pipelineStatus, type: workItem.type })
    .from(workItem)
    .where(eq(workItem.vault, vault))
    .orderBy(desc(workItem.adoId))
    .limit(PBI_LIMIT);
}
