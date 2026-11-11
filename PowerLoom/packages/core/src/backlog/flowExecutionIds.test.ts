import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { it } from "node:test";
import { workItem, type PowerLoomDb } from "@powerloom/db";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { flowExecutionIds } from "./backlogRows";

const databaseUrl = process.env.POWERLOOM_ACCESS_TEST_DATABASE_URL;

// The executions come out of the PBI's own query, one correlated subquery, not a second read matched by id.
it("lists, in the query of each PBI, the running flow executions that have tasks on it in numeric order, deleted tasks and finished executions left out", { skip: !databaseUrl }, async () => {
  const target = new URL(databaseUrl!);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/synthetic_access");
  const namespace = `flowexec_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: databaseUrl });
  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${namespace}` });

  try {
    await admin.query(`create schema ${namespace}`);
    await pool.query("create table work_item(ado_id integer primary key)");
    await pool.query("create table local_item(id text primary key, pbi_id integer, status text not null, data jsonb)");
    await pool.query("create table flow_execution(id text primary key, status text not null)");
    await pool.query("insert into flow_execution(id, status) values ('FX-2', 'running'), ('FX-10', 'running'), ('FX-1', 'done'), ('FX-9', 'running'), ('FX-3', 'running'), ('FX-4', 'failed'), ('FX-5', 'cancelled')");
    await pool.query("insert into work_item(ado_id) values (1), (2), (3)");
    await pool.query(`insert into local_item(id, pbi_id, status, data) values
      ('T-1', 1, 'open', '{"flowExecutionId":"FX-10","flowNodeId":"a"}'),
      ('T-2', 1, 'done', '{"flowExecutionId":"FX-1","flowNodeId":"a"}'),
      ('T-3', 1, 'open', '{"flowExecutionId":"FX-2","flowNodeId":"b"}'),
      ('T-3b', 1, 'done', '{"flowExecutionId":"FX-2","flowNodeId":"a"}'),
      ('T-4', 1, 'deleted', '{"flowExecutionId":"FX-9","flowNodeId":"a"}'),
      ('T-4b', 2, 'open', '{"flowExecutionId":"FX-4","flowNodeId":"a"}'),
      ('T-4c', 2, 'open', '{"flowExecutionId":"FX-5","flowNodeId":"a"}'),
      ('T-4d', 2, 'open', '{"flowExecutionId":"FX-404","flowNodeId":"a"}'),
      ('T-5', 1, 'open', '{}'),
      ('T-6', 2, 'open', '{"flowExecutionId":"","flowNodeId":"a"}'),
      ('T-7', 2, 'open', null),
      ('T-8', 3, 'open', '{"flowExecutionId":"FX-3","flowNodeId":"a"}')`);

    const db = drizzle(pool) as unknown as PowerLoomDb;
    const rows = await db.select({ adoId: workItem.adoId, flowExecutions: flowExecutionIds() }).from(workItem).orderBy(workItem.adoId);

    assert.deepEqual(rows.map((row) => [row.adoId, row.flowExecutions]), [[1, ["FX-2", "FX-10"]], [2, []], [3, ["FX-3"]]]);
  } finally {
    await pool.end();
    await admin.query(`drop schema if exists ${namespace} cascade`).finally(() => admin.end());
  }
});
