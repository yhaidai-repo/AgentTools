import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, it } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import { VaultIndex, type ScannedNote } from "@powerloom/vault";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { draftCandidates } from "./draftCandidates";

const databaseUrl = process.env.POWERLOOM_ACCESS_TEST_DATABASE_URL;
const now = new Date("2026-12-07T00:00:00Z");

function draft(name: string, captured: string, captureId = ""): ScannedNote {
  const id = captureId ? `captureId: ${captureId}\n` : "";
  const content = `---\ntitle: ${name}\ncaptured: ${captured}\n${id}---\nFacts`;

  return { path: `draft/${name}.md`, name, title: name, mtime: now, content };
}

async function withTasks(rows: [string, string, string, object][], run: (db: PowerLoomDb) => Promise<void>): Promise<void> {
  const target = new URL(databaseUrl!);

  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/synthetic_access");

  const namespace = `drafts_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: databaseUrl });
  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${namespace}` });

  try {
    await admin.query(`create schema ${namespace}`);
    await pool.query("create table local_item(id text primary key, kind text not null, status text not null, vault text not null, data jsonb, closed_at timestamptz)");

    for (const [id, kind, status, data] of rows) {
      await pool.query("insert into local_item(id, kind, status, vault, data, closed_at) values ($1, $2, $3, 'docs', $4, $5)", [id, kind, status, JSON.stringify(data), status === "dismissed" ? now : null]);
    }

    await run(drizzle(pool) as unknown as PowerLoomDb);
  } finally {
    await pool.end();
    await admin.query(`drop schema if exists ${namespace} cascade`).finally(() => admin.end());
  }
}

async function candidates(db: PowerLoomDb, drafts: ScannedNote[]) {
  const index = new VaultIndex("docs", drafts, [], []);
  const found = await draftCandidates(db, index, { staleDays: 15, now });

  return found.map((candidate) => [candidate.path, candidate.reason, candidate.taskIds]);
}

describe("draftCandidates", { skip: !databaseUrl }, () => {
  it("offers a draft stuck after its retry with its task ids, also once renamed", async () => {
    await withTasks([["T-2", "docs", "done", { draft: "old-name", draftKey: "draft:abc", draftStuck: ["T-1", "T-2"] }]], async (db) => {
      assert.deepEqual(await candidates(db, [draft("renamed", "2026-12-06", "abc")]), [["draft/renamed.md", "draft stuck after retry", ["T-1", "T-2"]]]);
    });
  });

  it("says a draft marked without a retry was left before retries began", async () => {
    await withTasks([["T-1", "docs", "done", { draft: "left", draftKey: "draft:abc", draftStuck: ["T-1"], draftNotRetried: true }]], async (db) => {
      assert.deepEqual(await candidates(db, [draft("left", "2026-12-06", "abc")]), [["draft/left.md", "draft left before retries began", ["T-1"]]]);
    });
  });

  it("offers a draft older than 14 days, but not a fresh one or one with an open merge task", async () => {
    await withTasks([["T-1", "docs", "open", { draft: "waiting", captured: "2026-11-01" }]], async (db) => {
      const drafts = [draft("old", "2026-11-01"), draft("fresh", "2026-12-01"), draft("waiting", "2026-11-01")];

      assert.deepEqual(await candidates(db, drafts), [["draft/old.md", "older than 14 days", []]]);
    });
  });

  it("leaves out a draft with a finding about it", async () => {
    const rows: [string, string, string, object][] = [
      ["F-1", "finding", "open", { evidence: ["draft/reported.md"] }],
      ["F-2", "finding", "dismissed", { evidence: ["draft/dismissed.md"] }],
    ];

    await withTasks(rows, async (db) => {
      assert.deepEqual(await candidates(db, [draft("reported", "2026-11-01"), draft("dismissed", "2026-11-01")]), []);
    });
  });
});
