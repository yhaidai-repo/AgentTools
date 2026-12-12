import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { it } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { relatedBlock, resultReferences } from "./relatedBlock";

const databaseUrl = process.env.POWERLOOM_ACCESS_TEST_DATABASE_URL;

const BODIES = [
  "# Plan written\n\nTwo plans.",
  "\n\n   \n## Heading with spaces\nmore",
  "###\nnext line",
  "   \n\t\n",
  "",
  "first\r\nsecond",
  "\r\n\r\nafter blank crlf lines",
  "x".repeat(200),
  `# ${"y".repeat(500)}\nmore`,
  "ünï cödé 日本語 title\nmore",
  "  indented line",
  "#nospace",
  "  # hash after spaces",
  "😀".repeat(100),
  `${"z".repeat(160)}\nexactly the limit`,
  `${"z".repeat(161)}\nover the limit`,
];

// What the code did before the database picked the line: the body travelled whole and `firstLineOf` took the title from it.
function titleOfWholeBody(body: string): string {
  const line = body.split(/\r?\n/).find((candidate) => candidate.trim())?.replace(/^#+\s*/, "") ?? "-";

  return line.length > 160 ? `${line.slice(0, 160)}…` : line;
}

// The first line comes out of the body in the query, and the context's related block stays as long as it was.
it("takes the title of each run result from the first non-blank line in the query, with the same text and the same context size as the whole body gave", { skip: !databaseUrl }, async () => {
  const target = new URL(databaseUrl!);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/synthetic_access");
  const namespace = `resultrefs_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: databaseUrl });
  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${namespace}` });

  try {
    await admin.query(`create schema ${namespace}`);
    await pool.query("create table run_result(id serial primary key, run_id bigint, task_id text, pbi_id integer, agent text not null, status text not null, body text not null, created_at timestamptz not null)");

    for (const [index, body] of BODIES.entries()) {
      await pool.query("insert into run_result(run_id, task_id, pbi_id, agent, status, body, created_at) values ($1, $2, 7, 'planning', 'complete', $3, $4)", [index === 3 ? null : 100 + index, `PT-7-${index}`, body, new Date(Date.UTC(2026, 11, 1, 10, index))]);
    }

    await pool.query("insert into run_result(run_id, task_id, pbi_id, agent, status, body, created_at) values (900, 'PT-8-1', 8, 'planning', 'complete', 'another PBI', '2026-12-01T09:00:00Z')");

    const db = drizzle(pool) as unknown as PowerLoomDb;
    const references = await resultReferences(db, 7);
    const wholeBody = BODIES.map((body, index) => ({ ref: index === 3 ? "RESULT-4" : `RUN-${100 + index}`, kind: `result of PT-7-${index} by planning`, status: "complete", title: titleOfWholeBody(body) }));

    assert.deepEqual(references.map((entry) => entry.title), wholeBody.map((entry) => entry.title));
    assert.equal(relatedBlock(references, []).length, relatedBlock(wholeBody, []).length);
    assert.deepEqual(references.map((entry) => [entry.ref, entry.kind, entry.status]), wholeBody.map((entry) => [entry.ref, entry.kind, entry.status]));
  } finally {
    await pool.end();
    await admin.query(`drop schema if exists ${namespace} cascade`).finally(() => admin.end());
  }
});
