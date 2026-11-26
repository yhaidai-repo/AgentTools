import { localItem, type PowerLoomDb } from "@powerloom/db";
import { and, ne, sql } from "drizzle-orm";
import { executionTaskConditions } from "../flows";
import type { TaskCoordinationRecord } from "../models/TaskCoordinationRecord";
import { coordinationRecordOf } from "./coordinationRecord";

const storedRecord = sql<unknown>`${localItem.data}->'coordination'`;

/** The coordination records of the execution's tasks, oldest task first, in one query that reads only the records. */
export async function readExecutionCoordinationRecords(db: PowerLoomDb, executionId: string): Promise<TaskCoordinationRecord[]> {
  const rows = await db
    .select({ taskId: localItem.id, taskTitle: localItem.title, coordination: storedRecord })
    .from(localItem)
    .where(and(executionTaskConditions([executionId]), ne(localItem.status, "deleted"), sql`${storedRecord} is not null`))
    .orderBy(localItem.createdAt, localItem.id);

  return rows.flatMap(taskRecordOf);
}

function taskRecordOf({ taskId, taskTitle, coordination }: { taskId: string; taskTitle: string; coordination: unknown }): TaskCoordinationRecord[] {
  const record = coordinationRecordOf(coordination);

  return record ? [{ taskId, taskTitle, record }] : [];
}
