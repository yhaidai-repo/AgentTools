import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, it } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { readPbiPlan, readTaskPlan } from "./itemPlan";
import { zonedDay } from "./zonedDay";

const databaseUrl = process.env.POWERLOOM_ACCESS_TEST_DATABASE_URL;

// Only the columns the readers use.
const TABLES = [
  "create table config(key text primary key, value jsonb not null, updated_at timestamptz not null default now())",
  "create table work_item(ado_id integer primary key, iteration_path text)",
  "create table schedule_slot(id serial primary key, pbi_id integer, task_id text, stage text not null, starts_at timestamptz not null, ends_at timestamptz not null, bound_starts_at timestamptz not null, bound_ends_at timestamptz not null)",
];

// PBI 7 (current sprint) has an implement slot after its planning; PBI 8 (next sprint) and the task RT-1 have none, so
// their first stage counts.
const ROWS = [
  `insert into config(key, value) values
    ('vault:work:workHours', '{"timeZone":"Europe/Kyiv"}'),
    ('vault:work:currentSprint', '"Team\\\\Sprint 1"'),
    ('vault:work:currentSprintDates', '{"path":"Team\\\\Sprint 1","start":"2026-11-23","finish":"2026-12-01"}')`,
  `insert into work_item(ado_id, iteration_path) values (7, 'Team\\Sprint 1'), (8, 'Team\\Sprint 2')`,
  `insert into schedule_slot(pbi_id, task_id, stage, starts_at, ends_at, bound_starts_at, bound_ends_at) values
    (7, null, 'planning', '2026-11-30 07:00Z', '2026-11-30 08:00Z', '2026-11-30 07:00Z', '2026-11-30 09:00Z'),
    (7, null, 'implement', '2026-11-30 09:00Z', '2026-12-01 10:00Z', '2026-11-30 11:00Z', '2026-12-02 10:00Z'),
    (7, null, 'implement', '2026-12-01 10:00Z', '2026-12-01 22:30Z', '2026-12-02 10:00Z', '2026-12-03 11:00Z'),
    (8, null, 'test', '2026-12-03 07:00Z', '2026-12-03 08:00Z', '2026-12-03 08:00Z', '2026-12-03 10:00Z'),
    (8, null, 'research', '2026-12-02 07:00Z', '2026-12-02 08:00Z', '2026-12-02 07:30Z', '2026-12-02 09:00Z'),
    (null, 'RT-1', 'research', '2026-11-30 12:00Z', '2026-11-30 13:00Z', '2026-11-30 14:00Z', '2026-11-30 16:00Z')`,
];

async function withSchedule(check: (db: PowerLoomDb) => Promise<void>): Promise<void> {
  const target = new URL(databaseUrl!);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/synthetic_access");
  const namespace = `schedule_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: databaseUrl });
  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${namespace}` });

  try {
    await admin.query(`create schema ${namespace}`);

    for (const statement of [...TABLES, ...ROWS]) {
      await pool.query(statement);
    }

    await check(drizzle(pool) as unknown as PowerLoomDb);
  } finally {
    await pool.end();
    await admin.query(`drop schema if exists ${namespace} cascade`).finally(() => admin.end());
  }
}

const at = (value: string) => new Date(value);

describe("the day a moment falls on", () => {
  it("is the time zone's, not UTC's", () => {
    assert.equal(zonedDay(at("2026-12-01T22:30:00Z"), "Europe/Kyiv"), "2026-12-02");
    assert.equal(zonedDay(at("2026-12-01T22:30:00Z"), "UTC"), "2026-12-01");
  });
});

describe("an item's plan in the saved schedule", { skip: !databaseUrl }, () => {
  it("dates a PBI from its implement stage to its last slot, late when that day is after the sprint's finish", async () => {
    await withSchedule(async (db) => {
      const plan = await readPbiPlan(db, "work", 7);

      assert.deepEqual(plan, {
        timeZone: "Europe/Kyiv",
        dates: {
          implementationStart: at("2026-11-30T09:00:00Z"),
          result: at("2026-12-01T22:30:00Z"),
          boundImplementationStart: at("2026-11-30T11:00:00Z"),
          boundResult: at("2026-12-03T11:00:00Z"),
          late: true,
        },
      });
    });
  });

  it("takes the first stage left when there is no implement slot, and is never late outside the current sprint", async () => {
    await withSchedule(async (db) => {
      const plan = await readPbiPlan(db, "work", 8);

      assert.deepEqual(plan?.dates.implementationStart, at("2026-12-02T07:00:00Z"));
      assert.deepEqual(plan?.dates.boundImplementationStart, at("2026-12-02T07:30:00Z"));
      assert.deepEqual(plan?.dates.result, at("2026-12-03T08:00:00Z"));
      assert.equal(plan?.dates.late, false);
    });
  });

  it("dates a task without a PBI, and has nothing for an item it holds no time for", async () => {
    await withSchedule(async (db) => {
      assert.deepEqual((await readTaskPlan(db, "work", "RT-1"))?.dates.result, at("2026-11-30T13:00:00Z"));
      assert.equal(await readTaskPlan(db, "work", "RT-404"), null);
      assert.equal(await readPbiPlan(db, "work", 404), null);
    });
  });
});
