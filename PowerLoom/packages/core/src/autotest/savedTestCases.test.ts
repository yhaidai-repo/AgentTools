import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, it } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { loadSavedTestCases } from "./savedTestCases";

const databaseUrl = process.env.POWERLOOM_ACCESS_TEST_DATABASE_URL;

async function withSchema(run: (db: PowerLoomDb, pool: Pool) => Promise<void>): Promise<void> {
  const target = new URL(databaseUrl!);
  assert.equal(target.hostname, "127.0.0.1");
  const namespace = `cases_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: databaseUrl });
  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${namespace}` });

  try {
    await admin.query(`create schema ${namespace}`);
    await pool.query("create table test_case(pbi_id integer not null, ado_id integer not null, title text not null, primary key (pbi_id, ado_id))");
    await run(drizzle(pool) as unknown as PowerLoomDb, pool);
  } finally {
    await pool.end();
    await admin.query(`drop schema if exists ${namespace} cascade`).finally(() => admin.end());
  }
}

describe("loadSavedTestCases", { skip: databaseUrl === undefined }, () => {
  it("lists the test cases of the PBI only, by id", async () => {
    await withSchema(async (db, pool) => {
      await pool.query("insert into test_case(pbi_id, ado_id, title) values (37173, 41883, 'Second'), (37173, 39550, 'First'), (5, 39550, 'Other PBI')");

      assert.deepEqual(await loadSavedTestCases(db, 37173), [{ id: 39550, title: "First" }, { id: 41883, title: "Second" }]);
    });
  });

  it("lists nothing for a PBI without saved test cases", async () => {
    await withSchema(async (db) => {
      assert.deepEqual(await loadSavedTestCases(db, 37173), []);
    });
  });
});
