import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { it } from "node:test";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import type { PowerLoomDb } from "@powerloom/db";
import { childIds, parentPbi, rootPbiId } from "./childItems";

const databaseUrl = process.env.POWERLOOM_ACCESS_TEST_DATABASE_URL;

it("walks work items nested to any depth: the parent, the root and every item below", { skip: !databaseUrl }, async () => {
  const target = new URL(databaseUrl!);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/synthetic_access");
  const namespace = `childitems_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: databaseUrl });
  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${namespace}` });

  try {
    await admin.query(`create schema ${namespace}`);
    await pool.query("create table work_item(ado_id integer primary key, parent_id integer, title text not null, vault text not null, pipeline_status text not null)");
    await pool.query(`insert into work_item(ado_id, parent_id, title, vault, pipeline_status) values
      (1, null, 'Top', 'v', 'new'), (2, 1, 'Child', 'v', 'new'), (3, 2, 'Grandchild', 'v', 'new'), (4, 3, 'Deepest', 'v', 'new'), (9, null, 'Other', 'v', 'new'),
      (20, 21, 'Loop A', 'v', 'new'), (21, 20, 'Loop B', 'v', 'new'), (30, 20, 'Into the loop', 'v', 'new'), (40, 40, 'Own parent', 'v', 'new')`);

    const db = drizzle(pool) as unknown as PowerLoomDb;

    assert.deepEqual([await rootPbiId(db, 4), await rootPbiId(db, 2), await rootPbiId(db, 1), await rootPbiId(db, 77)], [1, 1, 1, 77]);
    assert.deepEqual((await childIds(db, 1)).sort(), [2, 3, 4]);
    assert.deepEqual(await childIds(db, 3), [4]);
    assert.deepEqual(await childIds(db, 9), []);
    assert.equal((await parentPbi(db, 4))?.adoId, 3);
    assert.equal(await parentPbi(db, 1), null);
    assert.equal(await rootPbiId(db, 20), 20);
    assert.equal(await rootPbiId(db, 30), 30);
    assert.equal(await rootPbiId(db, 40), 40);
    assert.deepEqual((await childIds(db, 20)).sort(), [21, 30]);
    assert.deepEqual((await childIds(db, 21)).sort(), [20, 30]);
    assert.deepEqual(await childIds(db, 40), []);
    assert.equal((await parentPbi(db, 30))?.adoId, 20);
    assert.equal((await parentPbi(db, 40))?.adoId, 40);
  } finally {
    await pool.end();
    await admin.query(`drop schema if exists ${namespace} cascade`).finally(() => admin.end());
  }
});
