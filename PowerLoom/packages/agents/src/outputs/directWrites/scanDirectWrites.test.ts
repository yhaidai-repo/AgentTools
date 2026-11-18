import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { scanDirectWrites } from "./scanDirectWrites";

function repository(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "direct-writes-"));
  const all = { "PowerLoom/packages/db/src/schema.ts": 'export const localItem = pgTable("local_item", {});\nexport const vault = pgTable("vault", {});\n', ...files };

  for (const [path, content] of Object.entries(all)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }

  return root;
}

function scan(files: Record<string, string>) {
  const root = repository(files);

  try {
    return Object.fromEntries(scanDirectWrites(root).map((entry) => [entry.file, entry.writes]));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const DRIZZLE = 'import { localItem } from "@powerloom/db";\n';

describe("scanDirectWrites", () => {
  it("catches a drizzle write whatever the receiver is called, plain or qualified", () => {
    const found = scan({
      "PowerLoom/packages/x/src/a.ts": `${DRIZZLE}await store.conn.insert(localItem).values({});\nawait handle.update(schema.localItem).set({});\nawait anything\n  .delete(localItem);\n`,
    });

    assert.deepEqual(found, { "PowerLoom/packages/x/src/a.ts": 3 });
  });

  it("catches raw SQL writes and DDL given to sql, execute or query", () => {
    const found = scan({
      "PowerLoom/apps/y/src/b.ts": 'await db.execute(sql`insert into local_item(id) values (1)`);\nawait pool.query("update local_item set x = 1");\nawait pool.query(`\n  delete from local_item`);\nawait db.execute(sql`create table t(id int)`);\nawait db.execute(sql`select 1`);\n',
    });

    assert.deepEqual(found, { "PowerLoom/apps/y/src/b.ts": 4 });
  });

  it("reads .js, .mjs and .mts sources, the scripts folder and the sibling libraries", () => {
    const found = scan({
      "PowerLoom/scripts/c.mts": 'await pool.query("insert into vault values (1)");',
      "AgentUsage/src/d.js": 'await pool.query("delete from vault");',
      "PowerLoom/packages/x/src/e.mjs": 'await client.query("truncate vault");',
    });

    assert.deepEqual(found, { "AgentUsage/src/d.js": 1, "PowerLoom/packages/x/src/e.mjs": 1, "PowerLoom/scripts/c.mts": 1 });
  });

  it("leaves reads, comments, tests, a Map's delete and a file that does not use drizzle alone", () => {
    const found = scan({
      "PowerLoom/packages/x/src/f.ts": `${DRIZZLE}// await db.insert(localItem).values({});\nconst running = new Map<string, number>();\nrunning.delete(vault);\nawait db.select().from(localItem);\n`,
      "PowerLoom/packages/x/src/g.test.ts": `${DRIZZLE}await db.insert(localItem).values({});`,
      "PowerLoom/packages/x/src/h.ts": "list.delete(vault);",
    });

    assert.deepEqual(found, {});
  });
});
