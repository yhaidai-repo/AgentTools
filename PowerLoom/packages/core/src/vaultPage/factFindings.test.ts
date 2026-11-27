import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, it } from "node:test";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import type { PowerLoomDb } from "@powerloom/db";
import type { ProjectRegisterRecord } from "../models/ProjectRegisterRecord";
import { factFindingKey, readFactFindings } from "./factFindings";
import { factRows } from "./registerRows";

const databaseUrl = process.env.POWERLOOM_ACCESS_TEST_DATABASE_URL;

const record = (id: string, status: string): ProjectRegisterRecord => ({ project: "shop", path: "shop/shop-facts.md", id, title: `claim ${id}`, status, resolved: false, created: "2026-09-01", updated: "2026-09-01" });

describe("the findings of stale facts", () => {
  it("links a stale fact to its finding in the fact's row, and shows no link for a fact without one or one that is no longer stale", () => {
    const findings = new Map([[factFindingKey("shop/shop-facts.md", "FACT-002"), { id: "F-0007", pbiId: null }], [factFindingKey("shop/shop-facts.md", "FACT-003"), { id: "F-0008", pbiId: null }]]);

    const rows = factRows([record("FACT-001", "Current"), record("FACT-002", "Stale"), record("FACT-003", "Current")], findings);

    assert.deepEqual(rows.map((row) => [row.id, row.finding?.id]), [["FACT-001", undefined], ["FACT-002", "F-0007"], ["FACT-003", undefined]]);
  });

  it("finds the newest open finding per fact of the vault in the query", { skip: !databaseUrl }, async () => {
    const target = new URL(databaseUrl!);
    assert.equal(target.hostname, "127.0.0.1");
    assert.equal(target.pathname, "/synthetic_access");
    const namespace = `factfindings_${randomUUID().replaceAll("-", "")}`;
    const admin = new Pool({ connectionString: databaseUrl });
    const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${namespace}` });

    try {
      await admin.query(`create schema ${namespace}`);
      await pool.query("create table local_item(id text primary key, priority smallint, kind text not null, status text not null default 'open', pbi_id integer, vault text not null, data jsonb, created_at timestamptz not null default now())");
      await pool.query(`insert into local_item(id, kind, pbi_id, vault, data, created_at) values
        ('F-1', 'finding', null, 'work', '{"fact":{"path":"shop/shop-facts.md","id":"FACT-001"}}', '2026-11-01'),
        ('F-2', 'finding', 7, 'work', '{"fact":{"path":"shop/shop-facts.md","id":"FACT-001"}}', '2026-11-10'),
        ('F-7', 'finding', null, 'work', '{"fact":{"path":"shop/shop-facts.md","id":"FACT-001"}}', '2026-11-12'),
        ('F-3', 'finding', null, 'work', '{"fact":{"path":"shop/shop-facts.md","id":"FACT-002"}}', '2026-11-05'),
        ('F-4', 'finding', null, 'other', '{"fact":{"path":"shop/shop-facts.md","id":"FACT-003"}}', '2026-11-05'),
        ('F-5', 'finding', null, 'work', '{"type":"issue"}', '2026-11-05'),
        ('Q-6', 'question', null, 'work', '{"fact":{"path":"shop/shop-facts.md","id":"FACT-004"}}', '2026-11-05')`);

      await pool.query("update local_item set status = 'done' where id = 'F-7'");

      const found = await readFactFindings(drizzle(pool) as unknown as PowerLoomDb, "work");

      assert.deepEqual([...found.entries()].sort(), [
        [factFindingKey("shop/shop-facts.md", "FACT-001"), { id: "F-2", pbiId: 7 }],
        [factFindingKey("shop/shop-facts.md", "FACT-002"), { id: "F-3", pbiId: null }],
      ]);
    } finally {
      await pool.end();
      await admin.query(`drop schema if exists ${namespace} cascade`).finally(() => admin.end());
    }
  });
});
