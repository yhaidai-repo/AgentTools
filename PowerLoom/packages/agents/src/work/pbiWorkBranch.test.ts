import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { it } from "node:test";
import type { PowerLoomDb, workItem } from "@powerloom/db";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { pbiWorkBranch } from "./pbiWorkBranch";

type PbiRow = typeof workItem.$inferSelect;

const databaseUrl = process.env.POWERLOOM_ACCESS_TEST_DATABASE_URL;

const unstored = (adoId: number) => ({ adoId, workBranch: null }) as unknown as PbiRow;

async function withWorkItems(test: (db: PowerLoomDb, pool: Pool) => Promise<void>): Promise<void> {
  const target = new URL(databaseUrl!);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/synthetic_access");
  const namespace = `workbranch_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: databaseUrl });
  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${namespace}` });

  try {
    await admin.query(`create schema ${namespace}`);
    await pool.query("create table work_item(ado_id integer primary key, parent_id integer, work_branch text)");
    await pool.query("insert into work_item(ado_id, parent_id) values (1, null), (2, 1), (3, 2), (10, null), (11, 10)");

    await test(drizzle(pool) as unknown as PowerLoomDb, pool);
  } finally {
    await pool.end();
    await admin.query(`drop schema if exists ${namespace} cascade`).finally(() => admin.end());
  }
}

async function storedBranch(pool: Pool, adoId: number): Promise<string | null> {
  const { rows } = await pool.query("select work_branch from work_item where ado_id = $1", [adoId]);

  return rows[0]?.work_branch ?? null;
}

it("derives a PBI's branch from the top of its parents at first use and stores it", { skip: !databaseUrl }, async () => {
  await withWorkItems(async (db, pool) => {
    assert.equal(await pbiWorkBranch(db, unstored(3)), "powerloom/pbi-1");
    assert.equal(await storedBranch(pool, 3), "powerloom/pbi-1");
  });
});

it("keeps the stored branch after the parent chain changes, also for a run that loaded the PBI before it was stored", { skip: !databaseUrl }, async () => {
  await withWorkItems(async (db, pool) => {
    await pbiWorkBranch(db, unstored(3));
    await pool.query("update work_item set parent_id = null where ado_id = 2");

    assert.equal(await pbiWorkBranch(db, { adoId: 3, workBranch: "powerloom/pbi-1" } as unknown as PbiRow), "powerloom/pbi-1");
    assert.equal(await pbiWorkBranch(db, unstored(3)), "powerloom/pbi-1");
    assert.equal(await storedBranch(pool, 3), "powerloom/pbi-1");
  });
});

it("leaves one branch when two runs use the PBI first at the same time", { skip: !databaseUrl }, async () => {
  await withWorkItems(async (db, pool) => {
    const branches = await Promise.all([pbiWorkBranch(db, unstored(11)), pbiWorkBranch(db, unstored(11))]);

    assert.deepEqual(branches, ["powerloom/pbi-10", "powerloom/pbi-10"]);
    assert.equal(await storedBranch(pool, 11), "powerloom/pbi-10");
  });
});

it("answers the branch that won when another first use stores a different one at the same time", { skip: !databaseUrl }, async () => {
  await withWorkItems(async (db, pool) => {
    const other = pool.query("update work_item set work_branch = 'powerloom/pbi-other' where ado_id = 11 and work_branch is null");
    const [branch] = await Promise.all([pbiWorkBranch(db, unstored(11)), other]);

    assert.equal(branch, await storedBranch(pool, 11));
  });
});

it("answers a branch the migration stored without deriving one", { skip: !databaseUrl }, async () => {
  await withWorkItems(async (db, pool) => {
    await pool.query("update work_item set work_branch = 'powerloom/pbi-2' where ado_id = 3");

    assert.equal(await pbiWorkBranch(db, unstored(3)), "powerloom/pbi-2");
  });
});
