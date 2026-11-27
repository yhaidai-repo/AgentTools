import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, it } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { estimateCalibration } from "./estimateCalibration";
import { ESTIMATE_STAGES } from "./estimateStages";
import { reportedEffort } from "./reportedEffort";

const databaseUrl = process.env.POWERLOOM_ACCESS_TEST_DATABASE_URL;
const NO_DATA = { count: 0, p50: null, p80: null, calibrated: false };

const TABLES = [
  "create table work_item(ado_id integer primary key, vault text not null)",
  "create table local_item(id text primary key, pbi_id integer, kind text not null, status text not null, vault text not null default 'work', data jsonb, closed_at timestamptz)",
  "create table agent_run(id bigserial primary key, item_id text, started_at timestamptz not null, ended_at timestamptz)",
  "create table flow_execution(id text primary key, pbi_id integer, target_pbi_id integer, started_at timestamptz not null)",
  "create table pbi_estimate(id serial primary key, pbi_id integer not null, user_hours numeric, stages jsonb, created_at timestamptz not null)",
  "create table task_estimate(id serial primary key, task_id text not null, user_hours numeric, stages jsonb, created_at timestamptz not null)",
  "create table pbi_feedback(id serial primary key, pbi_id integer not null, effort_hours numeric not null, created_at timestamptz not null)",
];

describe("the calibration of a vault's estimates", { skip: !databaseUrl }, () => {
  it("has every stage and the user's time uncalibrated without data", async () => {
    await withStore(async (db) => {
      const calibration = await estimateCalibration(db, "work");

      assert.deepEqual(calibration.stages, ESTIMATE_STAGES.map((stage) => ({ stage, ...NO_DATA })));
      assert.deepEqual(calibration.userTotal, NO_DATA);
    });
  });

  it("gives the median and 80th percentile of run hours over estimated hours, calibrated from 10 PBIs", async () => {
    await withStore(async (db) => {
      for (let n = 1; n <= 10; n++) {
        await addImplementedPbi(db, n, { estimatedHours: 2, runHours: [n] });
      }

      await addImplementedPbi(db, 11, { estimatedHours: 2, runHours: [2], vault: "other" });

      const implement = await stageOf(db, "implement");

      assert.deepEqual(implement, { stage: "implement", count: 10, p50: 2.75, p80: 4.1, calibrated: true });
    });
  });

  it("is uncalibrated with 9 PBIs", async () => {
    await withStore(async (db) => {
      for (let n = 1; n <= 9; n++) {
        await addImplementedPbi(db, n, { estimatedHours: 1, runHours: [1] });
      }

      assert.deepEqual(await stageOf(db, "implement"), { stage: "implement", count: 9, p50: 1, p80: 1, calibrated: false });
    });
  });

  it("sums a stage's runs over its tasks and compares them with the latest estimate with stages made before the first run", async () => {
    await withStore(async (db) => {
      await addPbi(db, 1);
      await addEstimate(db, 1, "2025-12-30", [stage("planning", 8)]);
      await addEstimate(db, 1, "2025-12-31", [stage("planning", 4)]);
      await addEstimate(db, 1, "2025-12-31 12:00", null);
      await addEstimate(db, 1, "2026-01-01 12:00", [stage("planning", 100)]);
      await addTask(db, "T-1", 1, "design", "done");
      await addTask(db, "T-2", 1, "planning", "done");
      await addTask(db, "T-3", 1, "planning", "cancelled");
      await addRun(db, "T-1", "2026-01-01 10:00", 1);
      await addRun(db, "T-2", "2026-01-02 10:00", 1.5);
      await addRun(db, "T-2", "2026-01-03 10:00", 0.5);

      assert.deepEqual(await stageOf(db, "planning"), { stage: "planning", count: 1, p50: 0.75, p80: 0.75, calibrated: false });
    });
  });

  it("leaves out a stage that is not finished, was not run, or had no estimate ahead of it", async () => {
    await withStore(async (db) => {
      await addImplementedPbi(db, 1, { estimatedHours: 2, runHours: [1] });
      await addTask(db, "T-open", 1, "implement", "open");
      await addImplementedPbi(db, 2, { estimatedHours: 0, runHours: [1] });
      await addImplementedPbi(db, 3, { estimatedHours: 2, runHours: [] });
      await addImplementedPbi(db, 4, { estimatedHours: 2, runHours: [1], estimatedOn: "2026-02-01" });
      await addPbi(db, 5);
      await addEstimate(db, 5, "2025-12-31", [stage("implement", 2)]);
      await addTask(db, "T-5", 5, "implement", "cancelled");
      await addRun(db, "T-5", "2026-01-01 10:00", 1);

      assert.deepEqual(await stageOf(db, "implement"), { stage: "implement", ...NO_DATA });
    });
  });

  it("compares the hours of a PBI's time questions, summed, with the user total estimated before its first execution", async () => {
    await withStore(async (db) => {
      await addPbi(db, 1);
      await addExecution(db, "FX-1", 1, "2026-01-02");
      await addExecution(db, "FX-2", 1, "2026-01-05");
      await addUserEstimate(db, 1, "2026-01-01", 4);
      await addUserEstimate(db, 1, "2026-01-03", 100);
      await addTimeAnswer(db, "HT-1", { pbiId: 1, executionId: "FX-1", taskId: "T-1" }, 2);
      await addTimeAnswer(db, "HT-2", { pbiId: 1, executionId: "FX-2", taskId: "T-2" }, 4);
      await addTimeAnswer(db, "HT-3", { pbiId: 1, executionId: "FX-9", taskId: "T-3" }, null);
      await addFeedback(db, 1, 50, "2026-01-06");

      const calibration = await estimateCalibration(db, "work");

      assert.deepEqual(calibration.userTotal, { count: 1, p50: 1.5, p80: 1.5, calibrated: false });
    });
  });

  it("takes an older PBI's latest finish effort, against the estimate made before its first execution", async () => {
    await withStore(async (db) => {
      await addPbi(db, 1);
      await addExecution(db, "FX-1", 1, "2026-01-02");
      await addUserEstimate(db, 1, "2026-01-01", 8);
      await addUserEstimate(db, 1, "2026-01-03", 100);
      await addFeedback(db, 1, 50, "2026-01-04");
      await addFeedback(db, 1, 2, "2026-01-05");
      await addPbi(db, 2);
      await addUserEstimate(db, 2, "2026-01-01", 2);
      await addUserEstimate(db, 2, "2026-01-09", 100);
      await addFeedback(db, 2, 1.5, "2026-01-05");

      const { userTotal } = await estimateCalibration(db, "work");

      assert.deepEqual(userTotal, { count: 2, p50: 0.5, p80: 0.65, calibrated: false });
    });
  });

  it("compares work without a PBI with its task's estimate", async () => {
    await withStore(async (db) => {
      await addTask(db, "T-1", null, "implement", "done");
      await db.execute(sql`insert into task_estimate(task_id, user_hours, created_at) values ('T-1', 2, '2026-01-01')`);
      await addRun(db, "T-1", "2026-01-02 10:00", 1);
      await addTimeAnswer(db, "HT-1", { pbiId: null, executionId: null, taskId: "T-1" }, 3);

      const { userTotal } = await estimateCalibration(db, "work");

      assert.deepEqual(userTotal, { count: 1, p50: 1.5, p80: 1.5, calibrated: false });
      assert.equal((await estimateCalibration(db, "other")).userTotal.count, 0);
    });
  });

  it("reports each PBI's effort once, with when it was reported", async () => {
    await withStore(async (db) => {
      await addPbi(db, 1);
      await addTimeAnswer(db, "HT-1", { pbiId: 1, executionId: null, taskId: "T-1" }, 0.5);
      await addFeedback(db, 1, 9, "2026-01-01");
      await addPbi(db, 2);
      await addFeedback(db, 2, 3, "2026-01-02");

      const result = await db.execute(sql`select pbi_id, hours, reported_at is not null as reported from ${reportedEffort("work")} effort order by pbi_id`);

      assert.deepEqual(result.rows, [{ pbi_id: 1, hours: 0.5, reported: true }, { pbi_id: 2, hours: 3, reported: true }]);
    });
  });
});

async function withStore(test: (db: PowerLoomDb) => Promise<void>): Promise<void> {
  const target = new URL(databaseUrl!);

  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/synthetic_access");

  const namespace = `calibration_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: databaseUrl });
  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${namespace}` });

  try {
    await admin.query(`create schema ${namespace}`);

    for (const table of TABLES) {
      await pool.query(table);
    }

    await test(drizzle(pool) as unknown as PowerLoomDb);
  } finally {
    await pool.end();
    await admin.query(`drop schema if exists ${namespace} cascade`).finally(() => admin.end());
  }
}

async function stageOf(db: PowerLoomDb, name: string) {
  const calibration = await estimateCalibration(db, "work");

  return calibration.stages.find((figures) => figures.stage === name);
}

// A PBI whose one implement task is done, estimated before its runs.
async function addImplementedPbi(db: PowerLoomDb, pbiId: number, work: { estimatedHours: number; runHours: number[]; vault?: string; estimatedOn?: string }) {
  await addPbi(db, pbiId, work.vault);
  await addEstimate(db, pbiId, work.estimatedOn ?? "2025-12-31", [stage("implement", work.estimatedHours)]);
  await addTask(db, `IT-${pbiId}`, pbiId, "implement", "done");

  for (const hours of work.runHours) {
    await addRun(db, `IT-${pbiId}`, "2026-01-01 10:00", hours);
  }
}

function stage(name: string, agentHours: number) {
  return { stage: name, agentHours, userHours: 0 };
}

async function addPbi(db: PowerLoomDb, pbiId: number, vault = "work") {
  await db.execute(sql`insert into work_item(ado_id, vault) values (${pbiId}, ${vault})`);
}

async function addTask(db: PowerLoomDb, id: string, pbiId: number | null, kind: string, status: string) {
  await db.execute(sql`insert into local_item(id, pbi_id, kind, status) values (${id}, ${pbiId}, ${kind}, ${status})`);
}

async function addRun(db: PowerLoomDb, itemId: string, startedAt: string, hours: number) {
  await db.execute(sql`insert into agent_run(item_id, started_at, ended_at) values (${itemId}, ${startedAt}, ${startedAt}::timestamptz + make_interval(secs => ${hours * 3600}))`);
}

async function addEstimate(db: PowerLoomDb, pbiId: number, createdAt: string, stages: ReturnType<typeof stage>[] | null) {
  await db.execute(sql`insert into pbi_estimate(pbi_id, stages, created_at) values (${pbiId}, ${stages === null ? null : JSON.stringify(stages)}::jsonb, ${createdAt})`);
}

async function addUserEstimate(db: PowerLoomDb, pbiId: number, createdAt: string, userHours: number) {
  await db.execute(sql`insert into pbi_estimate(pbi_id, user_hours, created_at) values (${pbiId}, ${userHours}, ${createdAt})`);
}

async function addExecution(db: PowerLoomDb, id: string, pbiId: number, startedAt: string) {
  await db.execute(sql`insert into flow_execution(id, target_pbi_id, started_at) values (${id}, ${pbiId}, ${startedAt})`);
}

// A time question as PowerLoom stores it; `hours` null is one still open.
async function addTimeAnswer(db: PowerLoomDb, id: string, timeSpent: { pbiId: number | null; executionId: string | null; taskId: string }, hours: number | null) {
  const data = JSON.stringify({ timeSpent, ...(hours === null ? {} : { answer: { values: { hours } } }) });

  await db.execute(sql`insert into local_item(id, pbi_id, kind, status, data, closed_at) values (${id}, ${timeSpent.pbiId}, 'human', 'done', ${data}::jsonb, '2026-01-07')`);
}

async function addFeedback(db: PowerLoomDb, pbiId: number, hours: number, createdAt: string) {
  await db.execute(sql`insert into pbi_feedback(pbi_id, effort_hours, created_at) values (${pbiId}, ${hours}, ${createdAt})`);
}
