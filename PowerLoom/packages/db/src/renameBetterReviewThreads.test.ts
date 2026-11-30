import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { it } from "node:test";
import { Pool } from "pg";

const databaseUrl = process.env.POWERLOOM_ACCESS_TEST_DATABASE_URL;
const migration = readFileSync(new URL("../drizzle/0041_better_review_threads_name.sql", import.meta.url), "utf8");

it("renames Better Review's thread reads in the access log and the run tool calls, and leaves other rows alone", { skip: !databaseUrl }, async () => {
  const target = new URL(databaseUrl!);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/synthetic_access");
  const namespace = `rename_threads_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: databaseUrl });
  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${namespace}` });

  try {
    await admin.query(`create schema ${namespace}`);
    await pool.query("create table data_access(id serial primary key, tool text not null)");
    await pool.query("create table run_tool_call(id serial primary key, tool text not null)");
    await pool.query("insert into data_access(tool) values ('better-review:threads'), ('read_pr_threads'), ('read_doc')");
    await pool.query("insert into run_tool_call(tool) values ('better-review:threads'), ('write_result')");

    for (const statement of migration.split("--> statement-breakpoint")) {
      await pool.query(statement);
    }

    assert.deepEqual((await pool.query("select tool from data_access order by id")).rows.map((row) => row.tool), ["read_pr_threads", "read_pr_threads", "read_doc"]);
    assert.deepEqual((await pool.query("select tool from run_tool_call order by id")).rows.map((row) => row.tool), ["read_pr_threads", "write_result"]);
  } finally {
    await pool.end();
    await admin.query(`drop schema if exists ${namespace} cascade`).finally(() => admin.end());
  }
});
