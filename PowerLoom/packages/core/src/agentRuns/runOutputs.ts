import { agentRun, localItem, refinement, workItem, type PowerLoomDb } from "@powerloom/db";
import { and, eq, inArray } from "drizzle-orm";
import type { RunOutputsPbi } from "../models/RunOutputsPbi";
import type { RunOutputsView } from "../models/RunOutputsView";
import { recordingRefOf } from "../recordings/recordingPaths";

type RunRow = typeof agentRun.$inferSelect;

// What the run made: the PBI and refinement version it wrote, the items it created, and its outputs that are no item
// (the notes the tech-writer wrote); the recording files a browser case listed are counted, not listed.
export async function loadRunOutputs(db: PowerLoomDb, run: RunRow): Promise<RunOutputsView> {
  const outputs = (run.outputs ?? []).filter((output) => !output.includes("refinement"));
  const ids = outputs.filter((output) => recordingRefOf(output) === null);
  const items = ids.length > 0 ? await db.select().from(localItem).where(inArray(localItem.id, ids)) : [];

  return {
    pbi: await pbiOf(db, run),
    refinementVersion: await refinementVersionOf(db, run),
    items,
    notes: ids.filter((output) => !items.some((item) => item.id === output)),
    recordingFiles: outputs.length - ids.length,
  };
}

async function pbiOf(db: PowerLoomDb, run: RunRow): Promise<RunOutputsPbi | null> {
  if (!run.pbiId) {
    return null;
  }

  const [pbi] = await db.select({ vault: workItem.vault, adoId: workItem.adoId, vaultPath: workItem.vaultPath }).from(workItem).where(eq(workItem.adoId, run.pbiId));

  return pbi ?? null;
}

async function refinementVersionOf(db: PowerLoomDb, run: RunRow): Promise<number | null> {
  if (!run.pbiId) {
    return null;
  }

  const [version] = await db.select({ version: refinement.version }).from(refinement).where(and(eq(refinement.pbiId, run.pbiId), eq(refinement.runId, run.id)));

  return version?.version ?? null;
}
