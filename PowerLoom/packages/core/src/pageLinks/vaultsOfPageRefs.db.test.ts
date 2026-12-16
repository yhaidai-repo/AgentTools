import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, it } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { pageRefsOf } from "./pageRefsOf";
import { vaultsOfPageRefs } from "./vaultsOfPageRefs";

const databaseUrl = process.env.POWERLOOM_ACCESS_TEST_DATABASE_URL;

async function seed(pool: Pool): Promise<void> {
  await pool.query("create table work_item(ado_id integer primary key, vault text not null)");
  await pool.query("create table pull_request(id integer primary key, vault text not null)");
  await pool.query("create table flow_execution(id text primary key, vault text not null)");
  await pool.query("create table local_item(id text primary key, vault text not null)");
  await pool.query("create table agent_run(id bigint primary key, pbi_id integer, item_id text, parent_run_id bigint)");
  await pool.query("insert into work_item values (5, 'alpha')");
  await pool.query("insert into pull_request values (12, 'beta')");
  await pool.query("insert into flow_execution values ('FX-1', 'gamma')");
  await pool.query("insert into local_item values ('AT-1', 'beta')");
  await pool.query("insert into agent_run values (7, 5, null, null), (8, 5, 'AT-1', null), (9, null, null, 8), (10, null, null, null)");
}

async function withSchema(run: (db: PowerLoomDb) => Promise<void>): Promise<void> {
  const target = new URL(databaseUrl!);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/synthetic_access");
  const namespace = `pagevaults_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: databaseUrl });
  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${namespace}` });

  try {
    await admin.query(`create schema ${namespace}`);
    await seed(pool);
    await run(drizzle(pool) as unknown as PowerLoomDb);
  } finally {
    await pool.end();
    await admin.query(`drop schema if exists ${namespace} cascade`).finally(() => admin.end());
  }
}

describe("the vault of each linked page against a database", { skip: !databaseUrl }, () => {
  it("is the vault of the item, whatever its kind", async () => {
    await withSchema(async (db) => {
      const text = JSON.stringify({ taskId: "AT-1", executionId: "FX-1", pbiId: 5, prId: 12, runs: [{ runId: 7 }, { runId: 8 }, { runId: 9 }] });
      const vaults = await vaultsOfPageRefs(db, pageRefsOf(text));

      assert.deepEqual(Object.fromEntries(vaults), { "AT-1": "beta", "FX-1": "gamma", "PBI-5": "alpha", "Review of PR 12": "beta", "RUN-7": "alpha", "RUN-8": "beta", "RUN-9": "beta" });
    });
  });

  it("leaves out an id PowerLoom doesn't have, a run of no vault and an id too large for its column", async () => {
    await withSchema(async (db) => {
      const vaults = await vaultsOfPageRefs(db, pageRefsOf("PBI-99999999999999999999 PBI-6 RUN-10 RUN-11 FX-2 PBI-5"));

      assert.deepEqual(Object.fromEntries(vaults), { "PBI-5": "alpha" });
    });
  });
});
