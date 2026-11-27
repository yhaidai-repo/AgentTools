import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import type { PowerLoomDb } from "@powerloom/db";
import { refFile } from "./refFiles";

const databaseUrl = process.env.POWERLOOM_ACCESS_TEST_DATABASE_URL;

const TABLES = [
  "create table work_item(ado_id integer primary key, vault text not null, vault_path text)",
  "create table local_item(id text primary key, vault text not null, vault_path text, flow_execution_id text, data jsonb, priority smallint)",
  "create table attachment(id serial primary key, pbi_id integer, item_id text, vault_path text)",
  "create table run_result(id serial primary key, run_id bigint, task_id text, pbi_id integer)",
  "create table flow_execution(id text primary key, vault text not null, flow_id text not null, pbi_id integer)",
];

// The files a vault's backlog holds for the rows seeded below (the rows with a path but no file are "not written yet").
const FILES = [
  "pbi/PBI-7-login/PBI-7.md",
  "pbi/PBI-7-login/management/RT-7-001.md",
  "pbi/PBI-7-login/management/RT-7-001/RUN-41/result.md",
  "pbi/PBI-7-login/management/RT-7-001/attachments/ATT-9-ids.csv",
  "pbi/PBI-7-login/management/RUN-60/result.md",
  "pbi/PBI-7-login/management/RT-7-003/RUN-70/result.md",
  "pbi/PBI-7-login/flows/FL-3/FX-12/RT-7-004/RUN-71/result.md",
  "tasks/WT-005/RUN-72/result.md",
  "pbi/PBI-7-login/flows/FL-3/FX-12/RT-7-002.md",
  "tasks/WT-004.md",
  "tasks/WT-004/RUN-50/result.md",
];

async function seed(pool: Pool): Promise<void> {
  await pool.query("insert into work_item values (7, 'work', 'pbi/PBI-7-login/PBI-7.md'), (8, 'work', 'pbi/PBI-8-gone/PBI-8.md'), (9, 'work', null)");
  await pool.query(`insert into local_item values
    ('RT-7-001', 'work', 'pbi/PBI-7-login/management/RT-7-001.md', null, null),
    ('RT-7-002', 'work', 'pbi/PBI-7-login/flows/FL-3/FX-12/RT-7-002.md', 'FX-12', null),
    ('WT-004', 'work', 'tasks/WT-004.md', null, null),
    ('RT-7-003', 'work', null, null, null),
    ('RT-7-004', 'work', null, 'FX-12', null),
    ('WT-005', 'work', null, null, null)`);
  await pool.query("insert into attachment(id, pbi_id, item_id, vault_path) values (9, 7, 'RT-7-001', 'pbi/PBI-7-login/management/RT-7-001/attachments/ATT-9-ids.csv'), (10, null, 'WT-004', null)");
  await pool.query("insert into run_result(run_id, task_id, pbi_id) values (41, 'RT-7-001', 7), (50, 'WT-004', null), (60, null, 7), (70, 'RT-7-003', 7), (71, 'RT-7-004', 7), (72, 'WT-005', null)");
  await pool.query("insert into flow_execution values ('FX-12', 'work', 'FL-3', 7), ('FX-13', 'work', 'FL-3', null)");
}

async function withTree(test: (db: PowerLoomDb, mount: string) => Promise<void>): Promise<void> {
  const target = new URL(databaseUrl!);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/synthetic_access");
  const namespace = `reffiles_${randomUUID().replaceAll("-", "")}`;
  const mount = await mkdtemp(join(tmpdir(), "reffiles-"));
  const admin = new Pool({ connectionString: databaseUrl });
  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${namespace}` });

  try {
    await admin.query(`create schema ${namespace}`);

    for (const table of TABLES) {
      await pool.query(table);
    }

    await seed(pool);

    for (const file of FILES) {
      await mkdir(dirname(join(mount, "work", file)), { recursive: true });
      await writeFile(join(mount, "work", file), "note");
    }

    await test(drizzle(pool) as unknown as PowerLoomDb, mount);
  } finally {
    await pool.end();
    await admin.query(`drop schema if exists ${namespace} cascade`).finally(() => admin.end());
    await rm(mount, { recursive: true, force: true });
  }
}

describe("refFile", () => {
  it("names no file for a reference that is none of the tree's or can't be classified", async () => {
    assert.equal(await refFile({} as PowerLoomDb, "", "hello"), null);
    assert.equal(await refFile({} as PowerLoomDb, "", "PBI-7:plan"), null);
    assert.equal(await refFile({} as PowerLoomDb, "", "DRAFT-3"), null);
  });

  it("resolves PBI, TASK, RUN, FX and ATT references to the files and folders of the tree", { skip: !databaseUrl }, async () => {
    await withTree(async (db, mount) => {
      assert.equal(await refFile(db, mount, "PBI-7"), "work/pbi/PBI-7-login/PBI-7.md");
      assert.equal(await refFile(db, mount, "TASK-RT-7-001"), "work/pbi/PBI-7-login/management/RT-7-001.md");
      assert.equal(await refFile(db, mount, "RT-7-001"), "work/pbi/PBI-7-login/management/RT-7-001.md");
      assert.equal(await refFile(db, mount, "RUN-41"), "work/pbi/PBI-7-login/management/RT-7-001/RUN-41/result.md");
      assert.equal(await refFile(db, mount, "RUN-50"), "work/tasks/WT-004/RUN-50/result.md");
      assert.equal(await refFile(db, mount, "FX-12"), "work/pbi/PBI-7-login/flows/FL-3/FX-12");
      assert.equal(await refFile(db, mount, "ATT-9"), "work/pbi/PBI-7-login/management/RT-7-001/attachments/ATT-9-ids.csv");
      assert.equal(await refFile(db, mount, "TASK-WT-004"), "work/tasks/WT-004.md");
    });
  });

  it("resolves the result of a run whose task is gone to its work item's management folder, and of one whose task was deleted to the folder its note was in", { skip: !databaseUrl }, async () => {
    await withTree(async (db, mount) => {
      assert.equal(await refFile(db, mount, "RUN-60"), "work/pbi/PBI-7-login/management/RUN-60/result.md");
      assert.equal(await refFile(db, mount, "RUN-70"), "work/pbi/PBI-7-login/management/RT-7-003/RUN-70/result.md");
      assert.equal(await refFile(db, mount, "RUN-71"), "work/pbi/PBI-7-login/flows/FL-3/FX-12/RT-7-004/RUN-71/result.md");
      assert.equal(await refFile(db, mount, "RUN-72"), "work/tasks/WT-005/RUN-72/result.md");
    });
  });

  it("names no file for a note not written yet, a path not in the tree, a run without a result or something unknown", { skip: !databaseUrl }, async () => {
    await withTree(async (db, mount) => {
      assert.equal(await refFile(db, mount, "PBI-8"), null);
      assert.equal(await refFile(db, mount, "PBI-9"), null);
      assert.equal(await refFile(db, mount, "PBI-404"), null);
      assert.equal(await refFile(db, mount, "TASK-RT-7-003"), null);
      assert.equal(await refFile(db, mount, "RUN-42"), null);
      assert.equal(await refFile(db, mount, "FX-13"), null);
      assert.equal(await refFile(db, mount, "FX-99"), null);
      assert.equal(await refFile(db, mount, "ATT-10"), null);
    });
  });
});
