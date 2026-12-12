import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { it } from "node:test";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import type { PowerLoomDb } from "@powerloom/db";
import { loadPbiDocuments } from "./pbiDocuments";

const databaseUrl = process.env.POWERLOOM_ACCESS_TEST_DATABASE_URL;
const STORED_URL = "https://x.atlassian.net/wiki/spaces/S/pages/55/Stored";
const LOOSE_URL = "https://x.atlassian.net/wiki/spaces/S/pages/56/Loose";

it("lists a PBI's uploads and Confluence pages, a page stored as an upload once, and no note, task file or other PBI's file", { skip: !databaseUrl }, async () => {
  const target = new URL(databaseUrl!);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/synthetic_access");
  const namespace = `pbidocs_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: databaseUrl });
  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${namespace}` });

  try {
    await admin.query(`create schema ${namespace}`);
    await pool.query("create table work_item(ado_id integer primary key, confluence_pages jsonb not null default '[]')");
    await pool.query("create table attachment(id serial primary key, pbi_id integer, item_id text, source_url text, origin text not null default 'upload', file_name text not null, text text)");
    await pool.query("insert into work_item(ado_id, confluence_pages) values ($1, $2), (8, '[]')", [7, JSON.stringify([{ url: STORED_URL, title: "Stored page", why: "", by: "user" }, { url: LOOSE_URL, title: "Loose page", why: "", by: "user" }])]);
    await pool.query(`insert into attachment(pbi_id, item_id, source_url, origin, file_name, text) values
      (7, null, null, 'upload', 'spec.md', 'the spec'),
      (7, null, null, 'upload', 'chart.png', null),
      (7, null, '${STORED_URL}', 'confluence', 'stored.html', 'the page'),
      (7, null, 'https://example.com/news', 'agent', 'notes.md', 'notes an agent saved'),
      (7, 'Q-7-001', null, 'upload', 'answer.png', null),
      (8, null, null, 'upload', 'other.md', 'another PBI')`);

    const documents = await loadPbiDocuments(drizzle(pool) as unknown as PowerLoomDb, 7);

    assert.deepEqual(documents.map((document) => [document.ref, document.hasText, document.title]), [["ATT-1", true, null], ["ATT-2", false, null], ["ATT-3", true, "Stored page"], [LOOSE_URL, true, "Loose page"]]);
    assert.deepEqual(documents.map((document) => document.url), [null, null, STORED_URL, LOOSE_URL]);
    assert.deepEqual(await loadPbiDocuments(drizzle(pool) as unknown as PowerLoomDb, 99), []);
  } finally {
    await pool.end();
    await admin.query(`drop schema if exists ${namespace} cascade`).finally(() => admin.end());
  }
});
