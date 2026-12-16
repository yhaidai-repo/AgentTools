import { flowExecution, localItem, pullRequest, workItem, type PowerLoomDb } from "@powerloom/db";
import { inArray } from "drizzle-orm";
import { runVaultsOf } from "../agentRuns/vaultRuns";
import type { PageRef, PageRefKind } from "../models/PageRef";
import { pageRefLabel } from "./pageRefLabel";

type Owner = { id: string | number; vault: string | null };

const MAX_INTEGER_ID = 2_147_483_647;

const OWNERS: Record<PageRefKind, (db: PowerLoomDb, keys: string[]) => Promise<Owner[]>> = {
  task: (db, keys) => db.select({ id: localItem.id, vault: localItem.vault }).from(localItem).where(inArray(localItem.id, keys)),
  execution: (db, keys) => db.select({ id: flowExecution.id, vault: flowExecution.vault }).from(flowExecution).where(inArray(flowExecution.id, keys)),
  run: (db, keys) => runVaultsOf(db, keys.map(Number).filter(Number.isSafeInteger)),
  pbi: (db, keys) => db.select({ id: workItem.adoId, vault: workItem.vault }).from(workItem).where(inArray(workItem.adoId, integerIds(keys))),
  review: (db, keys) => db.select({ id: pullRequest.id, vault: pullRequest.vault }).from(pullRequest).where(inArray(pullRequest.id, integerIds(keys))),
};

// The vault each page's item belongs to, by the page's label, with one query per kind. An id PowerLoom doesn't have, and
// a run of no vault (a sync job), are left out.
export async function vaultsOfPageRefs(db: PowerLoomDb, refs: PageRef[]): Promise<Map<string, string>> {
  const kinds = [...new Set(refs.map((ref) => ref.kind))];
  const owners = await Promise.all(kinds.map((kind) => vaultsOfKind(db, kind, refs)));

  return new Map(owners.flat());
}

async function vaultsOfKind(db: PowerLoomDb, kind: PageRefKind, refs: PageRef[]): Promise<[string, string][]> {
  const keys = refs.filter((ref) => ref.kind === kind).map((ref) => ref.key);
  const owners = await OWNERS[kind](db, keys);

  return owners.flatMap(({ id, vault }): [string, string][] => (vault ? [[pageRefLabel({ kind, key: String(id) }), vault]] : []));
}

// A text may name an id no integer column can hold: it would fail the whole query.
function integerIds(keys: string[]): number[] {
  return keys.map(Number).filter((id) => id <= MAX_INTEGER_ID);
}
