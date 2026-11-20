import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, it } from "node:test";
import { RUNTIME_FOLDERS, sourceFiles, withoutComments } from "./scanDirectWrites";

const REPOSITORY_ROOT = resolve(import.meta.dirname, "../../../../../..");

// The item's status, hold, attempts, hand-off and close columns and its status history change through PowerLoom's endpoints only
// (single write API, stage 2). So no runtime file may write local_item or status_history at all, whatever the form (a drizzle
// update, insert or delete of the table under any name it is imported by, or raw SQL naming the table), unless its file is
// listed here with what its write is for. The list can only shrink: the writes left are the database writes of the vault writers (stage 3b) and a run flag.
const ITEM_WRITERS: Record<string, string> = {
  "PowerLoom/packages/agents/src/demonstration/DemonstrationWriter.ts": "stage 3b: database writes of a vault writer (the demonstration task and its input data)",
  "PowerLoom/packages/agents/src/deps/demonstrationRename/taskBodyRenames.ts": "stage 4: finished startup rename, to move into an EF migration",
  "PowerLoom/packages/agents/src/resume/planConversation.ts": "run lifecycle: clears the start-over flag",
  "PowerLoom/packages/agents/src/techWriter/blockedDraft.ts": "stage 3b: database writes of a vault writer (the question about a blocked draft)",
  "PowerLoom/packages/agents/src/techWriter/commitTechWriter.ts": "stage 3b: database writes of a vault writer (the task's resolution)",
  "PowerLoom/packages/agents/src/vaultReview/commitVaultReview.ts": "stage 3b: database writes of a vault writer (the review's resolution and findings)",
};

const TABLES = ["localItem", "statusHistory"];
const RAW_TABLE_WRITE = /\b(?:update|insert\s+into|delete\s+from|truncate(?:\s+table)?)\s+(?:only\s+)?(?:["`]?\w+["`]?\s*\.\s*)?["`]?(?:local_item|status_history)["`]?(?![\w])/i;

// The names a table is known by in a file: its export, and any `x as name` or `x: name` it is imported or destructured under.
function namesOf(source: string): string[] {
  return TABLES.flatMap((table) => [table, ...[...source.matchAll(new RegExp(String.raw`\b${table}\s*(?:as|:)\s*(\w+)`, "g"))].map((match) => match[1])]);
}

export function itemTableWrites(source: string): number {
  const code = withoutComments(source);
  const names = namesOf(code).join("|");
  const drizzle = new RegExp(String.raw`\.\s*(?:update|insert|delete)\s*\(\s*(?:[\w$]+\.)*(?:${names})\s*\)`, "g");
  const raw = new RegExp(RAW_TABLE_WRITE.source, "gi");

  return [...code.matchAll(drizzle)].length + [...code.matchAll(raw)].length + [...code.matchAll(/\bsetItemStatus\s*\(/g)].length;
}

function writersFound(): string[] {
  return RUNTIME_FOLDERS
    .flatMap((folder) => (existsSync(join(REPOSITORY_ROOT, folder)) ? sourceFiles(join(REPOSITORY_ROOT, folder)) : []))
    .filter((file) => itemTableWrites(readFileSync(file, "utf8")) > 0)
    .map((file) => relative(REPOSITORY_ROOT, file).replaceAll("\\", "/"));
}

describe("item status writes", () => {
  it("are made by PowerLoom's endpoints only: no runtime file writes local_item or status_history unless it is listed", () => {
    const unlisted = writersFound().filter((file) => !(file in ITEM_WRITERS));

    assert.deepEqual(unlisted, [], "end, settle or release the task through PowerLoom's API (POST /api/tasks/{id}/end, /settle, /recover-interrupted) instead");
  });

  it("are no longer made by a listed file that stopped writing: remove its entry", () => {
    const found = new Set(writersFound());

    assert.deepEqual(Object.keys(ITEM_WRITERS).filter((file) => !found.has(file)), []);
  });
});

describe("the forms of an item write", () => {
  const flagged = (source: string) => itemTableWrites(source) > 0;

  it("are all found, however the columns are set", () => {
    assert.ok(flagged("await db.update(localItem).set({ heldBy: [reason] }).where(eq(localItem.id, id));"));
    assert.ok(flagged("await db.update(localItem).set({ data: { ...d, dependsOn }, updatedAt: sql`now()` }).where(x);"));
    assert.ok(flagged("await db.update(localItem).set(patch).where(x);"));
    assert.ok(flagged("await db.update(localItem).set({ ...patch }).where(x);"));
    assert.ok(flagged("await db\n  .update(schema.localItem)\n  .set({ resolution });"));
    assert.ok(flagged("await tx.insert(statusHistory).values({ entityKind: \"item\" });"));
    assert.ok(flagged("await db.delete(localItem).where(x);"));
    assert.ok(flagged("await setItemStatus(db, id, \"open\", \"done\", actor);"));
  });

  it("are found through an aliased import", () => {
    assert.ok(flagged("import { localItem as items } from \"@powerloom/db\";\nawait db.update(items).set(patch);"));
    assert.ok(flagged("import { statusHistory as history } from \"@powerloom/db\";\nawait db.insert(history).values(row);"));
    assert.ok(flagged("const { localItem: items } = schema;\nawait db.insert(items).values(row);"));
  });

  it("are found as raw SQL, quoted or not", () => {
    assert.ok(flagged("await pool.query(\"update local_item set status = 'done' where id = $1\");"));
    assert.ok(flagged("await db.execute(sql`update \"local_item\" set x = 1`);"));
    assert.ok(flagged("await db.execute(sql`update public.\"local_item\" set x = 1`);"));
    assert.ok(flagged("await pool.query('insert into status_history(entity_kind) values ($1)');"));
    assert.ok(flagged("await pool.query(`\n  delete\n  from local_item where id = $1`);"));
  });

  it("leave reads, comments and other tables alone", () => {
    assert.ok(!flagged("const rows = await db.select().from(localItem).where(eq(localItem.id, id));"));
    assert.ok(!flagged("// await db.update(localItem).set({ status });\nawait db.update(agentRun).set({ outcome });"));
    assert.ok(!flagged("await pool.query(\"select * from local_item where id = $1\");"));
    assert.ok(!flagged("await pool.query(\"update agent_run set error = $1\");"));
  });
});
