import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, it } from "node:test";
import type { UsageQuery, UsageStore } from "@agenttools/usage";
import { agentRun, localItem, runResult, workItem, type PowerLoomDb } from "@powerloom/db";
import { and, eq, sql, type SQL } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { PgDialect } from "drizzle-orm/pg-core";
import { Pool } from "pg";
import { wrapSessionMessage } from "./sessionMessage";
import { loadRunAgentSessions } from "./runAgentSessions";
import { runInVault } from "./vaultRuns";

const databaseUrl = process.env.POWERLOOM_ACCESS_TEST_DATABASE_URL;

const usage = { records: async () => [{ runId: "11", costUsd: 0.04 }, { runId: "12", costUsd: 0.01 }] } as unknown as UsageStore;

// Real line breaks (a parameter, not an escape sequence): the whole answer must come back as the worker wrote it.
const CUT_OFF_ANSWER = ["Yes, 30 days.", "", "See OrderArchiver.", "", "- refunds: 60 days", "", "Answer ends here: ANSWER-TAIL-11"].join("\n");
const REFUNDS_ANSWER = ["Refunds differ", "", "They keep 60 days."].join("\n");

async function seed(pool: Pool): Promise<void> {
  await pool.query("create table work_item(ado_id integer primary key, vault text not null)");
  await pool.query("create table local_item(id text primary key, priority smallint, vault text not null)");
  await pool.query("create table agent_run(id bigint primary key, stage text not null, pbi_id integer, item_id text, parent_run_id bigint references agent_run(id) on delete cascade, continues_run_id bigint, model text, started_at timestamptz not null default now(), ended_at timestamptz, outcome text not null default 'running', error text, input text)");
  await pool.query("create table run_result(id serial primary key, run_id bigint unique, status text not null, body text not null)");
  await pool.query("insert into work_item(ado_id, vault) values (5, 'alpha')");
  await pool.query("insert into local_item(id, vault) values ('AT-1', 'beta')");
  await pool.query("insert into agent_run(id, stage, pbi_id, item_id) values (10, 'coordinator', 5, null), (20, 'coordinator', null, 'AT-1'), (30, 'coordinator', null, null), (40, 'coordinator', null, null)");
  await pool.query("insert into agent_run(id, stage, parent_run_id, continues_run_id, outcome, input) values (11, 'reviewer', 10, null, 'success', $1), (12, 'reviewer', 10, 11, 'success', $2), (21, 'reviewer', 20, null, 'failed', $3), (13, 'planner', 10, null, 'running', $4), (41, 'planner', 40, null, 'success', $5)", [wrapSessionMessage("coordinator", "Is the cut-off 30 days?"), wrapSessionMessage("coordinator", "And for refunds?"), wrapSessionMessage("coordinator", "q3"), wrapSessionMessage("coordinator", "q4"), wrapSessionMessage("coordinator", "not asked for")]);
  await pool.query("insert into run_result(run_id, status, body) values (11, 'complete', $1), (12, 'partial', $2)", [CUT_OFF_ANSWER, REFUNDS_ANSWER]);
  await pool.query("update agent_run set error = 'the provider refused' where id = 21");
  await pool.query("update agent_run set model = 'claude-opus-5-5', started_at = '2026-11-29T18:17:40Z', ended_at = '2026-11-29T18:17:58Z' where id = 11");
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
    assert.deepEqual(listed[0], { runId: 11, parentRunId: 10, worker: "reviewer", model: "claude-opus-5-5", modelLabel: "Claude Opus 5.5", startedAt: new Date("2026-11-29T18:17:40Z"), endedAt: new Date("2026-11-29T18:17:58Z"), isFollowUp: false, continuesRunId: null, threadRootRunId: 11, message: "Is the cut-off 30 days?", answer: "Yes, 30 days.", fullAnswer: CUT_OFF_ANSWER, status: "complete", outcome: "success", error: null, costUsd: 0.04 });
    assert.equal(listed[1].isFollowUp, true);
    assert.equal(listed[1].message, "And for refunds?");
    assert.equal(listed[1].status, "partial");
    assert.deepEqual([listed[2].answer, listed[2].status, listed[2].outcome, listed[2].costUsd], [null, null, "running", null]);
  });
});

it("threads two workers and a follow-up, each whole answer kept with its line breaks", { skip: !databaseUrl }, async () => {
  await withSchema(async (db) => {
    const listed = await loadRunAgentSessions(db, usage, 10);

    assert.deepEqual(listed.map((item) => [item.runId, item.worker, item.continuesRunId, item.threadRootRunId]), [[11, "reviewer", null, 11], [12, "reviewer", 11, 11], [13, "planner", null, 13]]);
    assert.deepEqual(listed.map((item) => item.fullAnswer), [CUT_OFF_ANSWER, REFUNDS_ANSWER, null]);
    assert.deepEqual(listed.map((item) => item.answer), ["Yes, 30 days.", "Refunds differ", null]);
  });
});

it("reads several asking runs' sessions at once, and only theirs", { skip: !databaseUrl }, async () => {
  await withSchema(async (db) => {
    const listed = await loadRunAgentSessions(db, usage, [10, 20, 10]);

    assert.deepEqual(listed.map((item) => [item.runId, item.parentRunId]), [[11, 10], [12, 10], [13, 10], [21, 20]]);
  });
});

it("lists nothing for a run that asked nobody, and names the failure of an agent session that had no answer", { skip: !databaseUrl }, async () => {
  await withSchema(async (db) => {
    assert.deepEqual(await loadRunAgentSessions(db, usage, 30), []);
    assert.deepEqual(await loadRunAgentSessions(db, usage, []), []);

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

// Without a database, every time: a chained stand-in for the session query (the pattern of toolCallRecord.test.ts) records what the loader asked and
// answers with the rows PostgreSQL would return for it, and the usage store records its reads. The query's shape and the threading are checked here;
// the tests above run the same query on a real PostgreSQL when it is configured.
describe("the agent session read without a database: one query, one cost read and the threads", () => {
  const dialect = new PgDialect();

  function recordingDb(rows: readonly Record<string, unknown>[]) {
    const asked = { selects: 0, columns: {} as Record<string, unknown>, from: undefined as unknown, joined: undefined as unknown, joinOn: undefined as SQL | undefined, where: undefined as SQL | undefined, order: [] as SQL[] };
    const builder = {
      select: (columns: Record<string, unknown>) => {
        asked.selects += 1;
        asked.columns = columns;

        return builder;
      },
      from: (table: unknown) => {
        asked.from = table;

        return builder;
      },
      leftJoin: (table: unknown, on: SQL) => {
        asked.joined = table;
        asked.joinOn = on;

        return builder;
      },
      where: (condition: SQL) => {
        asked.where = condition;

        return builder;
      },
      orderBy: async (...order: SQL[]) => {
        asked.order = order;

        return rows;
      },
    };

    return { db: builder as unknown as PowerLoomDb, asked };
  }

  function recordingUsage(costs: Record<string, number>) {
    const reads: UsageQuery[] = [];
    const store = {
      records: async (query: UsageQuery) => {
        reads.push(query);

        return Object.entries(costs).map(([runId, costUsd]) => ({ runId, costUsd }));
      },
    } as unknown as UsageStore;

    return { store, reads };
  }

  // One row as the session query returns it: a worker's run under the run that asked, its result already written unless overridden.
  function sessionRow(id: number, parentRunId: number, overrides: Record<string, unknown> = {}) {
    return { id, stage: "reviewer", model: "claude-opus-5-5", startedAt: new Date("2026-11-29T18:17:40Z"), endedAt: null, parentRunId, continuesRunId: null, outcome: "success", error: null, input: wrapSessionMessage("coordinator", `Message ${id}`), status: "complete", body: `Answer ${id}.`, ...overrides };
  }

  it("reads one run's sessions in one projected query: their results joined in, only that run's, oldest first", async () => {
    const { db, asked } = recordingDb([sessionRow(11, 10)]);

    await loadRunAgentSessions(db, recordingUsage({}).store, 10);

    const where = dialect.sqlToQuery(asked.where!);

    assert.equal(asked.selects, 1);
    assert.deepEqual(Object.keys(asked.columns), ["id", "stage", "model", "startedAt", "endedAt", "parentRunId", "continuesRunId", "outcome", "error", "input", "status", "body"]);
    assert.deepEqual([asked.columns.parentRunId, asked.columns.continuesRunId, asked.columns.body], [agentRun.parentRunId, agentRun.continuesRunId, runResult.body]);
    assert.deepEqual([asked.columns.model, asked.columns.startedAt, asked.columns.endedAt], [agentRun.model, agentRun.startedAt, agentRun.endedAt]);
    assert.deepEqual([asked.from, asked.joined], [agentRun, runResult]);
    assert.equal(dialect.sqlToQuery(asked.joinOn!).sql, '"run_result"."run_id" = "agent_run"."id"');
    assert.deepEqual([where.sql, where.params], ['"agent_run"."parent_run_id" in ($1)', [10]]);
    assert.deepEqual(asked.order.map((order) => dialect.sqlToQuery(order).sql), ['"agent_run"."id" asc']);
  });

  it("reads several runs' sessions in that one query, each asking run once, and the costs of exactly the returned sessions in one read", async () => {
    const { db, asked } = recordingDb([sessionRow(11, 10), sessionRow(12, 10, { continuesRunId: 11 }), sessionRow(21, 20)]);
    const usage = recordingUsage({ "11": 0.04, "12": 0 });
    const listed = await loadRunAgentSessions(db, usage.store, [10, 20, 10]);
    const where = dialect.sqlToQuery(asked.where!);

    assert.equal(asked.selects, 1);
    assert.deepEqual([where.sql, where.params], ['"agent_run"."parent_run_id" in ($1, $2)', [10, 20]]);
    assert.equal(usage.reads.length, 1);
    assert.deepEqual(usage.reads[0].runIds, ["11", "12", "21"]);
    assert.deepEqual(listed.map((item) => [item.runId, item.parentRunId, item.costUsd]), [[11, 10, 0.04], [12, 10, 0], [21, 20, null]]);
    assert.deepEqual([listed[0].model, listed[0].modelLabel, listed[0].startedAt, listed[0].endedAt], ["claude-opus-5-5", "Claude Opus 5.5", new Date("2026-11-29T18:17:40Z"), null]);
  });

  it("asks nothing for no runs, and reads no costs for a run that asked nobody", async () => {
    const unasked = recordingDb([sessionRow(11, 10)]);
    const nobody = recordingDb([]);
    const usage = recordingUsage({ "11": 0.04 });

    assert.deepEqual(await loadRunAgentSessions(unasked.db, usage.store, []), []);
    assert.deepEqual(await loadRunAgentSessions(nobody.db, usage.store, 30), []);
    assert.deepEqual([unasked.asked.selects, nobody.asked.selects, usage.reads.length], [0, 1, 0]);
  });

  it("keeps the caller's whole message and the worker's whole answer, line breaks and all, beside the answer's first line", async () => {
    const message = ["Is the cut-off 30 days?", "Check OrderArchiver.", "MESSAGE-TAIL"].join("\n");
    const body = ["## Yes, 30 days.", "", "OrderArchiver keeps an order 30 days.", "", "ANSWER-TAIL"].join("\n");
    const { db } = recordingDb([sessionRow(11, 10, { input: wrapSessionMessage("coordinator", message), body })]);
    const [item] = await loadRunAgentSessions(db, recordingUsage({}).store, 10);

    assert.deepEqual([item.message, item.answer, item.fullAnswer], [message, "Yes, 30 days.", body]);
  });

  it("threads interleaved workers and a follow-up of a follow-up oldest first, and keeps two sessions with the same worker apart", async () => {
    const rows = [
      sessionRow(11, 10),
      sessionRow(12, 10, { stage: "planner" }),
      sessionRow(13, 10, { continuesRunId: 11 }),
      sessionRow(14, 10),
      sessionRow(15, 10, { continuesRunId: 13 }),
      sessionRow(16, 10, { stage: "planner", continuesRunId: 12 }),
    ];
    const listed = await loadRunAgentSessions(recordingDb(rows).db, recordingUsage({}).store, 10);

    assert.deepEqual(listed.map((item) => [item.runId, item.worker, item.isFollowUp, item.continuesRunId, item.threadRootRunId]), [
      [11, "reviewer", false, null, 11],
      [12, "planner", false, null, 12],
      [13, "reviewer", true, 11, 11],
      [14, "reviewer", false, null, 14],
      [15, "reviewer", true, 13, 11],
      [16, "planner", true, 12, 12],
    ]);
  });

  it("threads each asking run's sessions on their own: another run's message, a missing one or a loop starts a thread there, every message kept once", { timeout: 5_000 }, async () => {
    const rows = [
      sessionRow(11, 10),
      sessionRow(12, 10, { continuesRunId: 11 }),
      sessionRow(21, 20, { continuesRunId: 11 }),
      sessionRow(22, 20, { continuesRunId: 21 }),
      sessionRow(23, 20, { continuesRunId: 99 }),
      sessionRow(24, 20, { continuesRunId: 99 }),
      sessionRow(25, 20, { continuesRunId: 26 }),
      sessionRow(26, 20, { continuesRunId: 25 }),
      sessionRow(27, 20, { continuesRunId: 27 }),
    ];
    const listed = await loadRunAgentSessions(recordingDb(rows).db, recordingUsage({}).store, [10, 20]);

    assert.deepEqual(listed.map((item) => [item.runId, item.parentRunId, item.threadRootRunId]), [
      [11, 10, 11],
      [12, 10, 11],
      [21, 20, 21],
      [22, 20, 21],
      [23, 20, 23],
      [24, 20, 23],
      [25, 20, 25],
      [26, 20, 25],
      [27, 20, 27],
    ]);
  });
});
