import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { it } from "node:test";
import type { UsageStore } from "@agenttools/usage";
import { agentRun, localItem, workItem, type PowerLoomDb } from "@powerloom/db";
import { and, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { wrapSessionMessage } from "./sessionMessage";
import { loadRunAgentSessions } from "./runAgentSessions";
import { runInVault } from "./vaultRuns";

const databaseUrl = process.env.POWERLOOM_ACCESS_TEST_DATABASE_URL;

const usage = { records: async () => [{ runId: "11", costUsd: 0.04 }, { runId: "12", costUsd: 0.01 }] } as unknown as UsageStore;

async function seed(pool: Pool): Promise<void> {
  await pool.query("create table work_item(ado_id integer primary key, vault text not null)");
  await pool.query("create table local_item(id text primary key, vault text not null)");
  await pool.query("create table agent_run(id bigint primary key, stage text not null, pbi_id integer, item_id text, parent_run_id bigint references agent_run(id) on delete cascade, continues_run_id bigint, outcome text not null default 'running', error text, input text)");
  await pool.query("create table run_result(id serial primary key, run_id bigint unique, status text not null, body text not null)");
  await pool.query("insert into work_item(ado_id, vault) values (5, 'alpha')");
  await pool.query("insert into local_item(id, vault) values ('AT-1', 'beta')");
  await pool.query("insert into agent_run(id, stage, pbi_id, item_id) values (10, 'coordinator', 5, null), (20, 'coordinator', null, 'AT-1'), (30, 'coordinator', null, null)");
  await pool.query("insert into agent_run(id, stage, parent_run_id, continues_run_id, outcome, input) values (11, 'reviewer', 10, null, 'success', $1), (12, 'reviewer', 10, 11, 'success', $2), (21, 'reviewer', 20, null, 'failed', $3), (13, 'planner', 10, null, 'running', $4)", [wrapSessionMessage("coordinator", "Is the cut-off 30 days?"), wrapSessionMessage("coordinator", "And for refunds?"), wrapSessionMessage("coordinator", "q3"), wrapSessionMessage("coordinator", "q4")]);
  await pool.query("insert into run_result(run_id, status, body) values (11, 'complete', E'Yes, 30 days.\\n\\nSee OrderArchiver.'), (12, 'partial', 'Refunds differ')");
  await pool.query("update agent_run set error = 'the provider refused' where id = 21");
}

async function withSchema(run: (db: PowerLoomDb) => Promise<void>): Promise<void> {
  const target = new URL(databaseUrl!);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/synthetic_access");
  const namespace = `sessions_${randomUUID().replaceAll("-", "")}`;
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

async function runIdsIn(db: PowerLoomDb, vault: string): Promise<number[]> {
  const rows = await db
    .select({ id: agentRun.id })
    .from(agentRun)
    .leftJoin(localItem, sql`${localItem.id} = ${agentRun.itemId}`)
    .leftJoin(workItem, sql`${workItem.adoId} = ${agentRun.pbiId}`)
    .where(and(runInVault(vault)));

  return rows.map((row) => row.id).sort((a, b) => a - b);
}

it("an agent session's run belongs to the vault of the run that asked, through its task or its PBI; a run with neither is nobody's", { skip: !databaseUrl }, async () => {
  await withSchema(async (db) => {
    assert.deepEqual(await runIdsIn(db, "alpha"), [10, 11, 12, 13]);
    assert.deepEqual(await runIdsIn(db, "beta"), [20, 21]);
    assert.deepEqual(await runIdsIn(db, "gamma"), []);
  });
});

it("lists the run's agent sessions oldest first: who, the caller's own words, the first line of the answer, its status and cost", { skip: !databaseUrl }, async () => {
  await withSchema(async (db) => {
    const listed = await loadRunAgentSessions(db, usage, 10);

    assert.deepEqual(listed.map((item) => item.runId), [11, 12, 13]);
    assert.deepEqual(listed[0], { runId: 11, worker: "reviewer", isFollowUp: false, message: "Is the cut-off 30 days?", answer: "Yes, 30 days.", status: "complete", outcome: "success", error: null, costUsd: 0.04 });
    assert.equal(listed[1].isFollowUp, true);
    assert.equal(listed[1].message, "And for refunds?");
    assert.equal(listed[1].status, "partial");
    assert.deepEqual([listed[2].answer, listed[2].status, listed[2].outcome, listed[2].costUsd], [null, null, "running", null]);
  });
});

it("lists nothing for a run that asked nobody, and names the failure of an agent session that had no answer", { skip: !databaseUrl }, async () => {
  await withSchema(async (db) => {
    assert.deepEqual(await loadRunAgentSessions(db, usage, 30), []);

    const [failed] = await loadRunAgentSessions(db, usage, 20);

    assert.deepEqual([failed.answer, failed.error, failed.outcome], [null, "the provider refused", "failed"]);
  });
});

it("deleting the run that asked deletes its agent sessions", { skip: !databaseUrl }, async () => {
  await withSchema(async (db) => {
    await db.delete(agentRun).where(eq(agentRun.id, 10));

    assert.deepEqual(await runIdsIn(db, "alpha"), []);
  });
});
