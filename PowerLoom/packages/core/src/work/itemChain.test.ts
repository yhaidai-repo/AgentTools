import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { it } from "node:test";
import { inArray, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { pgTable, text } from "drizzle-orm/pg-core";
import { Pool } from "pg";
import { belowItem, itemAndBelow, LOCAL_ITEMS, topOfChain } from "./itemChain";

const databaseUrl = process.env.POWERLOOM_ACCESS_TEST_DATABASE_URL;
const items = pgTable("local_item", { id: text("id").primaryKey(), parentId: text("parent_id") });

it("walks tasks up and down without looping on a parent cycle, the start never its own descendant", { skip: !databaseUrl }, async () => {
  const target = new URL(databaseUrl!);

  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/synthetic_access");

  const namespace = `itemchain_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: databaseUrl });
  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${namespace}` });

  try {
    await admin.query(`create schema ${namespace}`);
    await pool.query("create table local_item(id text primary key, priority smallint, parent_id text)");
    await pool.query(`insert into local_item(id, parent_id) values
      ('TT-001', null), ('TT-002', 'TT-001'), ('TT-003', 'TT-002'),
      ('LT-001', 'LT-002'), ('LT-002', 'LT-001'), ('LT-003', 'LT-001'), ('LT-009', 'LT-009')`);

    const db = drizzle(pool);
    const idsOf = async (subquery: ReturnType<typeof sql>) => (await db.select({ id: items.id }).from(items).where(inArray(items.id, subquery))).map((row) => row.id).sort();

    assert.deepEqual(await idsOf(topOfChain(LOCAL_ITEMS, "TT-003")), ["TT-001"]);
    assert.deepEqual(await idsOf(topOfChain(LOCAL_ITEMS, "LT-003")), []);
    assert.deepEqual(await idsOf(topOfChain(LOCAL_ITEMS, "LT-009")), []);
    assert.deepEqual(await idsOf(belowItem(LOCAL_ITEMS, "TT-001")), ["TT-002", "TT-003"]);
    assert.deepEqual(await idsOf(belowItem(LOCAL_ITEMS, "LT-001")), ["LT-002", "LT-003"]);
    assert.deepEqual(await idsOf(belowItem(LOCAL_ITEMS, "LT-009")), []);
    assert.deepEqual(await idsOf(itemAndBelow(LOCAL_ITEMS, "LT-002")), ["LT-001", "LT-002", "LT-003"]);
    assert.deepEqual(await idsOf(itemAndBelow(LOCAL_ITEMS, "TT-002")), ["TT-002", "TT-003"]);
  } finally {
    await pool.end();
    await admin.query(`drop schema if exists ${namespace} cascade`).finally(() => admin.end());
  }
});
