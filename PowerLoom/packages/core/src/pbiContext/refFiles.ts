import { attachment, flowExecution, localItem, runResult, workItem, type PowerLoomDb } from "@powerloom/db";
import { eq, sql } from "drizzle-orm";
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { LocatedFile } from "../models/LocatedFile";
import type { ParsedRef } from "../models/ParsedRef";
import type { RefFamily } from "../models/RefFamily";
import { executionRef } from "./refNames";
import { parseRef } from "./refParser";
import { deletedTaskNoteOf, executionFolderIn, orphanResultFileOf, resultFileOf } from "./treeFiles";

type Locator = (db: PowerLoomDb, ref: ParsedRef) => Promise<LocatedFile | null>;

// The families whose reference is a note or file of the backlog tree: PBI, TASK, RUN (its result), FX (its folder) and ATT.
const LOCATORS: Partial<Record<RefFamily, Locator>> = {
  PBI: pbiNote,
  TASK: taskNote,
  RUN: runResultNote,
  FX: executionFolder,
  ATT: attachmentFile,
};

/** The file or folder a reference is in the backlog tree, as `<vault>/<path>` from the backlog mount, or null when it has
 *  none: another kind of reference, a version of a PBI (a snapshot in the database), a note not written yet, or one that is
 *  not at its stored path (the notes are moved into the tree at start; a path that does not exist is not offered). */
export async function refFile(db: PowerLoomDb, backlogMount: string, ref: string): Promise<string | null> {
  const parsed = parseRef(ref);
  const located = parsed && !parsed.version ? await LOCATORS[parsed.family]?.(db, parsed) : null;

  if (!located) {
    return null;
  }

  const relative = `${located.vault}/${located.path}`;

  return existsSync(join(backlogMount, relative)) ? relative : null;
}

async function pbiNote(db: PowerLoomDb, ref: ParsedRef): Promise<LocatedFile | null> {
  const [row] = await db.select({ vault: workItem.vault, path: workItem.vaultPath }).from(workItem).where(eq(workItem.adoId, Number(ref.id)));

  return located(row?.vault, row?.path);
}

async function taskNote(db: PowerLoomDb, ref: ParsedRef): Promise<LocatedFile | null> {
  const [row] = await db.select({ vault: localItem.vault, path: localItem.vaultPath }).from(localItem).where(eq(localItem.id, ref.id));

  return located(row?.vault, row?.path);
}

// RUN-<n>: the result note in the run's folder under its task. A task that was deleted (its row stays, its path is cleared)
// keeps its runs where its note was; a task that is gone altogether has them in its work item's management folder, by the run.
// A run that wrote no result has none.
async function runResultNote(db: PowerLoomDb, ref: ParsedRef): Promise<LocatedFile | null> {
  const runId = Number(ref.id);
  const [row] = await db
    .select({
      vault: sql<string | null>`coalesce(${localItem.vault}, ${workItem.vault})`,
      taskRow: localItem.id,
      taskPath: localItem.vaultPath,
      pbiPath: workItem.vaultPath,
      flowId: flowExecution.flowId,
      executionId: flowExecution.id,
    })
    .from(runResult)
    .leftJoin(localItem, eq(localItem.id, runResult.taskId))
    .leftJoin(workItem, eq(workItem.adoId, runResult.pbiId))
    .leftJoin(flowExecution, sql`${flowExecution.id} = ${localItem.data}->>'flowExecutionId'`)
    .where(eq(runResult.runId, runId));

  if (!row) {
    return null;
  }

  return located(row.vault, resultPathOf(row, runId));
}

type ResultRow = { taskRow: string | null; taskPath: string | null; pbiPath: string | null; flowId: string | null; executionId: string | null };

function resultPathOf(row: ResultRow, runId: number): string | null {
  if (row.taskPath) {
    return resultFileOf(row.taskPath, runId);
  }

  if (row.taskRow) {
    const execution = row.flowId && row.executionId ? { flowId: row.flowId, executionId: row.executionId } : null;

    return resultFileOf(deletedTaskNoteOf(row.taskRow, row.pbiPath, execution), runId);
  }

  return row.pbiPath ? orphanResultFileOf(row.pbiPath, runId) : null;
}

// FX-<n>: the folder its tasks' notes are in, under the work item it ran for (an execution is no note of its own); one that
// ran for a task without a PBI has none.
async function executionFolder(db: PowerLoomDb, ref: ParsedRef): Promise<LocatedFile | null> {
  const id = executionRef(ref.id);
  const [row] = await db
    .select({ vault: flowExecution.vault, flowId: flowExecution.flowId, pbiPath: workItem.vaultPath })
    .from(flowExecution)
    .innerJoin(workItem, eq(workItem.adoId, flowExecution.pbiId))
    .where(eq(flowExecution.id, id));

  return row?.pbiPath ? located(row.vault, executionFolderIn(row.pbiPath, row.flowId, id)) : null;
}

async function attachmentFile(db: PowerLoomDb, ref: ParsedRef): Promise<LocatedFile | null> {
  const [row] = await db
    .select({ vault: sql<string | null>`coalesce(${workItem.vault}, ${localItem.vault})`, path: attachment.vaultPath })
    .from(attachment)
    .leftJoin(workItem, eq(workItem.adoId, attachment.pbiId))
    .leftJoin(localItem, eq(localItem.id, attachment.itemId))
    .where(eq(attachment.id, Number(ref.id)));

  return located(row?.vault, row?.path);
}

function located(vault: string | null | undefined, path: string | null | undefined): LocatedFile | null {
  return vault && path ? { vault, path } : null;
}
