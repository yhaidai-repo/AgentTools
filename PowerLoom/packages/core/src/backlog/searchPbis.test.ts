import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, it } from "node:test";
import { type PowerLoomDb } from "@powerloom/db";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { pbiIdStartPattern, pbiSearchPattern, searchPbis } from "./searchPbis";

const databaseUrl = process.env.POWERLOOM_ACCESS_TEST_DATABASE_URL;

describe("pbiSearchPattern", () => {
  it("is null for blank text, so every PBI matches", () => {
    assert.equal(pbiSearchPattern("  "), null);
    assert.equal(pbiSearchPattern("#"), null);
  });

  it("holds the text literally, without a leading #", () => {
    assert.equal(pbiSearchPattern(" #102 "), "%102%");
    assert.equal(pbiSearchPattern("100%_a\\b"), "%100\\%\\_a\\\\b%");
  });

  it("searches the id of a pasted Azure DevOps link or PBI-123", () => {
    assert.equal(pbiSearchPattern("https://dev.azure.com/o/p/_workitems/edit/41776"), "%41776%");
    assert.equal(pbiSearchPattern("https://dev.azure.com/o/p/_boards/board/t/T/Stories/?workitem=41776"), "%41776%");
    assert.equal(pbiSearchPattern("PBI-9"), "%9%");
  });
});

describe("pbiIdStartPattern", () => {
  it("is the start of the id for a number, #number, PBI-number or a pasted link", () => {
    assert.equal(pbiIdStartPattern("102"), "102%");
    assert.equal(pbiIdStartPattern(" #102 "), "102%");
    assert.equal(pbiIdStartPattern("PBI-9"), "9%");
    assert.equal(pbiIdStartPattern("https://dev.azure.com/o/p/_workitems/edit/41776"), "41776%");
  });

  it("is null for words, so only the title is searched and no id can match them", () => {
    assert.equal(pbiIdStartPattern("E2E smoke"), null);
    assert.equal(pbiIdStartPattern("100%_a"), null);
    assert.equal(pbiIdStartPattern("  "), null);
  });
});

// The filter, the order and the cut run in the one query.
it("finds the vault's PBIs by a part of the title or the start of the id, newest change first, at most the limit, closed items and bugs and tasks too, as the server accepts any work item of the vault as a parent", { skip: !databaseUrl }, async () => {
  const target = new URL(databaseUrl!);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/synthetic_access");
  const namespace = `searchpbis_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: databaseUrl });
  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${namespace}` });

  try {
    await admin.query(`create schema ${namespace}`);
    await pool.query("create table work_item(ado_id integer primary key, title text not null, type text not null default 'Product Backlog Item', closed_by_user boolean not null default false, vault text, ado_changed_at timestamptz, created_at timestamptz not null default now())");
    await pool.query(`insert into work_item(ado_id, title, vault, ado_changed_at) values
      (102, 'Export the Report', 'a', '2026-11-01'),
      (210, 'Report builder', 'a', '2026-11-03'),
      (1020, 'Other', 'a', '2026-11-02'),
      (300, 'Report 100% done', 'b', '2026-11-04'),
      (400, 'Quarterly REPORT', 'a', '2026-11-02')`);
    await pool.query("insert into work_item(ado_id, title, type, closed_by_user, vault, ado_changed_at) values (500, 'Closed report bug', 'Bug', true, 'a', '2026-11-05'), (501, 'Report task', 'Task', false, 'a', '2026-10-30')");

    const db = drizzle(pool) as unknown as PowerLoomDb;
    const ids = async (text: string, limit = 10) => (await searchPbis(db, "a", text, limit)).map((choice) => choice.id);

    assert.deepEqual(await ids("report"), [500, 210, 400, 102, 501]);
    assert.deepEqual(await ids("report", 2), [500, 210]);
    assert.deepEqual(await ids("#102"), [1020, 102]);
    assert.deepEqual(await ids(""), [500, 210, 1020, 400, 102, 501]);
    assert.deepEqual(await ids("100%"), []);
  } finally {
    await pool.end();
    await admin.query(`drop schema if exists ${namespace} cascade`).finally(() => admin.end());
  }
});
