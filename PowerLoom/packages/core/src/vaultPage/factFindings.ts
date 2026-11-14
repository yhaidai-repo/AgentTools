import { localItem, type PowerLoomDb } from "@powerloom/db";
import { and, desc, eq, sql } from "drizzle-orm";
import type { FactFindingLink } from "../models/FactFindingLink";

const FINDING = "finding";
const OPEN = "open";

// A finding about a fact carries `data.fact = { path, id }` (the review writes it with the finding); this is the one key the
// Maintenance tab and the review both use for "this fact".
export function factFindingKey(path: string, id: string): string {
  return `${path}#${id}`;
}

// The newest open finding per fact of the vault, found in the query: the facts the review marked Stale, each with where its finding is.
export async function readFactFindings(db: PowerLoomDb, vault: string): Promise<Map<string, FactFindingLink>> {
  const factPath = sql<string>`${localItem.data}->'fact'->>'path'`;
  const factId = sql<string>`${localItem.data}->'fact'->>'id'`;
  const rows = await db
    .selectDistinctOn([factPath, factId], { path: factPath, factId, id: localItem.id, pbiId: localItem.pbiId })
    .from(localItem)
    .where(and(eq(localItem.kind, FINDING), eq(localItem.status, OPEN), eq(localItem.vault, vault), sql`${localItem.data}->'fact' is not null`))
    .orderBy(factPath, factId, desc(localItem.createdAt));

  return new Map(rows.map((row) => [factFindingKey(row.path, row.factId), { id: row.id, pbiId: row.pbiId }]));
}
