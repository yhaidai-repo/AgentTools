import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import type { PowerLoomDb } from "@powerloom/db";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { readAttachmentAction } from "../actions/readAttachmentAction";
import { readRefAction } from "../actions/readRefAction";
import type { ActionContext } from "../models/ActionContext";
import type { OwnedRecord } from "../models/OwnedRecord";
import { textPage } from "../textPages";
import { readRef } from "./readRef";
import { refInVaults } from "./refOwnership";
import { parseRef } from "./refParser";

const databaseUrl = process.env.POWERLOOM_ACCESS_TEST_DATABASE_URL;

// Only the columns the ownership checks and the TASK, RUN, RESULT and TC readers use.
const TABLES = [
  "create table work_item(ado_id integer primary key, vault text not null, vault_path text)",
  `create table local_item(id text primary key, kind text not null default 'research', status text not null default 'done', priority smallint, title text not null default 't',
    pbi_id integer, parent_id text, body text, resolution text, data jsonb, created_at timestamptz not null default now(), closed_at timestamptz, vault text not null, vault_path text, flow_execution_id text)`,
  `create table agent_run(id bigint primary key, stage text not null, pbi_id integer, item_id text, outcome text not null default 'success', error text,
    started_at timestamptz not null default now(), ended_at timestamptz, parent_run_id bigint)`,
  `create table run_result(id integer primary key, run_id bigint, task_id text, pbi_id integer, agent text not null default 'a', status text not null default 'complete',
    body text not null, data jsonb, evidence jsonb, created_at timestamptz not null default now())`,
  "create table pull_request(id integer primary key, vault text not null)",
  "create table code_review_version(id serial primary key, pr_id integer not null, run_id bigint)",
  "create table flow_execution(id text primary key, vault text not null, flow_id text not null default 'FL-1')",
  "create table attachment(id integer primary key, pbi_id integer, item_id text, file_name text not null default 'f.txt', text text, size_bytes integer not null default 1, vault_path text)",
  "create table vault_capture(id integer primary key, pbi_id integer not null)",
  "create table flow(id text primary key, vault text not null)",
  "create table task_schedule(id integer primary key, vault text not null)",
  "create table review_comment(id text primary key, pr_id integer not null)",
  `create table test_case(pbi_id integer not null, ado_id integer not null, title text not null, state text not null default 'Ready', priority integer, rev integer not null default 1,
    steps_md text not null, parameters text, fetched_at timestamptz not null default now(), primary key (pbi_id, ado_id))`,
];

// Two vaults with one of everything each, written so each row's canary names its vault; plus the rows whose owner comes
// from elsewhere (an agent session, a review run, an orphan result) or from nowhere (a job's run, a result of nothing).
const ROWS = [
  "insert into work_item(ado_id, vault) values (100, 'work'), (200, 'other')",
  "insert into local_item(id, pbi_id, vault, body) values ('RT-100-001', 100, 'work', 'canary-work'), ('RT-200-001', 200, 'other', 'canary-other'), ('XT-001', null, 'work', 'canary-work-xt')",
  `insert into agent_run(id, stage, pbi_id, item_id, parent_run_id) values
    (1, 'research', 100, 'RT-100-001', null), (2, 'research', 200, 'RT-200-001', null),
    (3, 'sync', null, null, null), (4, 'worker', null, null, 2), (5, 'review', null, null, null), (6, 'report-desk', null, 'XT-001', null)`,
  `insert into run_result(id, run_id, task_id, pbi_id, body) values
    (11, 1, 'RT-100-001', 100, 'result-canary-work'), (12, 2, 'RT-200-001', 200, 'result-canary-other'),
    (13, null, null, null, 'result-of-nothing'), (14, 4, null, null, 'session-result'), (15, null, null, 200, 'orphan-run-result')`,
  "insert into pull_request(id, vault) values (900, 'other'), (901, 'work')",
  "insert into code_review_version(pr_id, run_id) values (900, 5)",
  "insert into flow_execution(id, vault) values ('FX-7', 'work'), ('FX-8', 'other')",
  "insert into attachment(id, pbi_id, item_id, text) values (31, 100, null, 'att-work'), (32, null, 'RT-200-001', 'att-other'), (33, null, null, 'att-of-nothing')",
  "insert into vault_capture(id, pbi_id) values (41, 100), (42, 200)",
  "insert into flow(id, vault) values ('FL-001', 'work'), ('FL-002', 'other')",
  "insert into task_schedule(id, vault) values (1, 'work'), (2, 'other')",
  "insert into review_comment(id, pr_id) values ('RC-901-001', 901), ('RC-900-001', 900)",
  "insert into test_case(pbi_id, ado_id, title, steps_md) values (100, 500, 'Work case', 'work steps'), (200, 600, 'Other case', 'other steps'), (100, 700, 'Shared id, work', 'work 700'), (200, 700, 'Shared id, other', 'other 700')",
];

describe("ownership of every reference family (report PR-01a236c5)", { skip: !databaseUrl }, () => {
  const namespace = `refowner_${randomUUID().replaceAll("-", "")}`;
  let admin: Pool;
  let pool: Pool;
  let db: PowerLoomDb;

  before(async () => {
    const target = new URL(databaseUrl!);

    assert.equal(target.hostname, "127.0.0.1");
    assert.equal(target.pathname, "/synthetic_access");

    admin = new Pool({ connectionString: databaseUrl });
    pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${namespace}` });

    await admin.query(`create schema ${namespace}`);

    for (const statement of [...TABLES, ...ROWS]) {
      await pool.query(statement);
    }

    db = drizzle(pool) as unknown as PowerLoomDb;
  });

  after(async () => {
    await pool.end();
    await admin.query(`drop schema if exists ${namespace} cascade`).finally(() => admin.end());
  });

  const owned = (ref: string, vault: string) => refInVaults(db, parseRef(ref)!, [vault]);

  it("gives each family's reference to its own vault and refuses it to the other, both ways", async () => {
    const pairs: [string, string][] = [
      ["PBI-100", "PBI-200"], ["PBI-100:plan", "PBI-200:build"],
      ["TASK-RT-100-001", "TASK-RT-200-001"], ["RT-100-001", "RT-200-001"], ["TASK-RT-100-001:plan", "TASK-RT-200-001:build"],
      ["RUN-1", "RUN-2"], ["RESULT-11", "RESULT-12"], ["FX-7", "FX-8"], ["ATT-31", "ATT-32"], ["DRAFT-41", "DRAFT-42"], ["TC-500", "TC-600"],
    ];

    for (const [workRef, otherRef] of pairs) {
      assert.deepEqual([await owned(workRef, "work"), await owned(workRef, "other"), await owned(otherRef, "other"), await owned(otherRef, "work")], [true, false, true, false], `${workRef} / ${otherRef}`);
    }
  });

  it("gives a reference to a caller with several vaults when one of them owns it", async () => {
    assert.deepEqual([await refInVaults(db, parseRef("TASK-RT-200-001")!, ["work", "other"]), await refInVaults(db, parseRef("TASK-RT-200-001")!, ["work", "third"])], [true, false]);
  });

  it("gives a flow, a schedule, a pull request and a review comment, addressed by id, to their own vault only", async () => {
    const records: [OwnedRecord, OwnedRecord][] = [
      [{ family: "FLOW", id: "FL-001" }, { family: "FLOW", id: "FL-002" }],
      [{ family: "SCHEDULE", id: "1" }, { family: "SCHEDULE", id: "2" }],
      [{ family: "PR", id: "901" }, { family: "PR", id: "900" }],
      [{ family: "COMMENT", id: "RC-901-001" }, { family: "COMMENT", id: "RC-900-001" }],
    ];

    for (const [work, other] of records) {
      assert.deepEqual([await refInVaults(db, work, ["work"]), await refInVaults(db, work, ["other"]), await refInVaults(db, other, ["other"]), await refInVaults(db, other, ["work"])], [true, false, true, false], work.family);
    }
  });

  it("refuses a reference that doesn't exist", async () => {
    for (const ref of ["PBI-999", "TASK-RT-999-001", "RUN-99", "RESULT-99", "FX-99", "ATT-99", "DRAFT-99", "TC-999"]) {
      assert.equal(await owned(ref, "work"), false, ref);
    }
  });

  it("refuses a reference whose owner can't be established: a job's run, a result and an upload of nothing", async () => {
    assert.deepEqual([await owned("RUN-3", "work"), await owned("RUN-3", "other"), await owned("RESULT-13", "work"), await owned("RESULT-13", "other"), await owned("ATT-33", "work")], [false, false, false, false, false]);
  });

  it("finds the owner through the asking run for an agent session, the pull request for a review run and the PBI for a result whose run is gone", async () => {
    assert.deepEqual([await owned("RUN-4", "other"), await owned("RUN-4", "work"), await owned("RESULT-14", "other"), await owned("RESULT-14", "work")], [true, false, true, false]);
    assert.deepEqual([await owned("RUN-5", "other"), await owned("RUN-5", "work"), await owned("RESULT-15", "other"), await owned("RESULT-15", "work")], [true, false, true, false]);
    assert.deepEqual([await owned("RUN-6", "work"), await owned("RUN-6", "other")], [true, false]);
  });

  it("gives a test case id both vaults have to each, and shows each vault its own case only", async () => {
    const work = await readRef(db, "", "TC-700", { vaults: ["work"] });
    const other = await readRef(db, "", "TC-700", { vaults: ["other"] });
    const everyVault = await readRef(db, "", "TC-700");

    assert.match(work.ok ? work.value : "", /^# TC-700: Shared id, work[\s\S]*Tests: PBI-100\n[\s\S]*work 700$/);
    assert.doesNotMatch(work.ok ? work.value : "", /other|PBI-200/);
    assert.match(other.ok ? other.value : "", /^# TC-700: Shared id, other[\s\S]*Tests: PBI-200\n/);
    assert.match(everyVault.ok ? everyVault.value : "", /Tests: (PBI-100, PBI-200|PBI-200, PBI-100)/);
  });

  it("reads TASK, RUN and RESULT in their own vault and answers another vault's exactly as a missing one, with no body or file", async () => {
    const reads: [string, string, string][] = [["TASK-RT-100-001", "TASK-RT-200-001", "canary"], ["RUN-1", "RUN-2", "result-canary"], ["RESULT-11", "RESULT-12", "result-canary"]];

    for (const [workRef, otherRef, canary] of reads) {
      const own = await readRef(db, "", workRef, { vaults: ["work"] });
      const foreign = await readRefAction.run(sessionIn("work"), { ref: otherRef });
      const missing = await readRefAction.run(sessionIn("work"), { ref: workRef.replace(/\d+/, "99") });

      assert.match(own.ok ? own.value : "", new RegExp(`${canary}-work`), workRef);
      assert.deepEqual(foreign, { ok: false, error: `Nothing found for ${otherRef}. Use a reference exactly as a PBI context lists it.` }, otherRef);
      assert.equal(missing.ok, false);
      assert.doesNotMatch(JSON.stringify(foreign), /canary|other\//);
    }
  });

  it("reads a PBI's upload with read_attachment in the PBI's vault only, another vault's and a missing PBI answering alike", async () => {
    const attachmentOf = (pbiId: number, id: string, vault?: string) => readAttachmentAction.run(vault ? sessionIn(vault) : ({ db } as ActionContext), { pbiId, id, offset: 0 });

    assert.deepEqual(await attachmentOf(100, "ATT-31", "work"), { ok: true, value: { text: textPage("att-work", 0) } });
    assert.deepEqual(await attachmentOf(100, "ATT-31", "other"), { ok: false, error: "No PBI-100 in vault other." });
    assert.deepEqual(await attachmentOf(200, "ATT-32", "work"), { ok: false, error: "No PBI-200 in vault work." });
    assert.deepEqual(await attachmentOf(999, "ATT-31", "work"), { ok: false, error: "No PBI-999 in vault work." });
    assert.deepEqual(await attachmentOf(100, "ATT-31"), { ok: true, value: { text: textPage("att-work", 0) } });
  });

  it("finds with read_attachment no upload by a PBI it isn't uploaded for: a task's file, or a file of nothing", async () => {
    assert.equal((await readAttachmentAction.run(sessionIn("other"), { pbiId: 200, id: "ATT-32", offset: 0 })).ok, false);
    assert.equal((await readAttachmentAction.run(sessionIn("work"), { pbiId: 100, id: "ATT-33", offset: 0 })).ok, false);
  });

  it("still reads every vault for a caller with no vault, the person on the web", async () => {
    for (const ref of ["TASK-RT-200-001", "RUN-2", "RESULT-12", "RUN-3", "RESULT-13"]) {
      assert.equal((await readRef(db, "", ref)).ok, true, ref);
    }
  });

  function sessionIn(vault: string): ActionContext {
    return { db, backlogMount: "", sessionVault: vault } as ActionContext;
  }
});
