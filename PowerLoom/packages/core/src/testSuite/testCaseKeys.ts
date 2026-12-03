import { repo, type PowerLoomDb } from "@powerloom/db";
import { and, eq, inArray, or, sql } from "drizzle-orm";

/** A catalogue repo and the name its test cases are kept under. */
export interface TestCaseRepoKey {
  repo: string;
  key: string;
}

const lowerName = sql<string>`lower(${repo.name})`;
const lowerFolder = sql<string>`lower(${repo.testCasesFolder})`;

// The test-case folder key of each catalogue repo name (one query on `repo`): its `test_cases_folder`, else the name itself. A name the catalogue
// doesn't have keeps its own name, as the API does, so a repo no longer in the catalogue still reads its notes. Names compare without case.
export async function testCaseKeysOf(db: PowerLoomDb, vault: string, names: string[]): Promise<TestCaseRepoKey[]> {
  const lowered = [...new Set(names.map((name) => name.trim().toLowerCase()))];

  if (lowered.length === 0) {
    return [];
  }

  const rows = await db.select({ name: repo.name, folder: repo.testCasesFolder }).from(repo).where(and(eq(repo.vault, vault), inArray(lowerName, lowered)));

  return names.map((name) => ({ repo: name, key: keyOfName(rows, name) }));
}

// A reference's qualifier is the folder key, or the repo's name (mapped to its key): the key of the repo that answers to it, else the qualifier itself.
export async function testCaseKeyOfQualifier(db: PowerLoomDb, vault: string, qualifier: string): Promise<string> {
  const lowered = qualifier.trim().toLowerCase();
  const rows = await db.select({ name: repo.name, folder: repo.testCasesFolder }).from(repo).where(and(eq(repo.vault, vault), or(eq(lowerName, lowered), eq(lowerFolder, lowered))));

  return rows.length > 0 ? keyOf(rows[0]) : qualifier.trim();
}

function keyOfName(rows: { name: string; folder: string | null }[], name: string): string {
  const row = rows.find((candidate) => candidate.name.toLowerCase() === name.trim().toLowerCase());

  return row ? keyOf(row) : name.trim();
}

function keyOf(row: { name: string; folder: string | null }): string {
  return row.folder && row.folder.trim() ? row.folder.trim() : row.name;
}
