import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { it } from "node:test";
import { agentRun, localItem } from "@powerloom/db";
import { desc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { ITEM_ROW_COLUMNS, RUN_ROW_COLUMNS } from "@powerloom/core";

const databaseUrl = process.env.POWERLOOM_ACCESS_TEST_DATABASE_URL;

// The PBI page reads its runs and items whole except the two long texts: a run's input and an item's body are not selected.
it("reads a PBI's runs and items with every column but a run's input and an item's body", { skip: !databaseUrl }, async () => {
  const target = new URL(databaseUrl!);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/synthetic_access");
  const namespace = `pbidetailcols_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: databaseUrl });
  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${namespace}` });

  try {
    await admin.query(`create schema ${namespace}`);
    await pool.query(`create table local_item(id text primary key, kind text not null, pbi_id integer, parent_id text, flow_execution_id text, title text not null, status text not null, assignee text not null, body text,
      data jsonb, resolution text, held_by jsonb not null default '[]', handed_on_at timestamptz, attempts integer not null default 0, start_over boolean not null default false, priority smallint, created_by_run bigint,
      vault_path text, vault text, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), closed_at timestamptz)`);
    await pool.query("create table flow_execution(id text primary key, definition jsonb not null)");
    await pool.query(`create table agent_run(id bigserial primary key, stage text not null, pbi_id integer, item_id text, prompt_version text, model text, started_at timestamptz not null default now(), ended_at timestamptz,
      outcome text not null default 'running', error text, input text, outputs jsonb, conversation_id uuid, continues_run_id bigint, parent_run_id bigint, commit_root_run_id bigint, commit_started_at timestamptz,
      commit_completed_at timestamptz)`);
    await pool.query(`insert into local_item(id, kind, pbi_id, title, status, assignee, body, data, held_by, created_at) values
      ('AT-7-1', 'research', 7, 'Research it', 'open', 'agent:better-research', 'the whole brief', '{"needsWeb":true}', '["no slot"]', '2026-12-01T10:00:00Z'),
      ('AT-8-1', 'research', 8, 'Other PBI', 'open', 'human', 'brief', null, '[]', '2026-12-01T10:00:00Z')`);
    await pool.query(`insert into agent_run(id, stage, pbi_id, item_id, input, outcome, started_at, ended_at, outputs) values
      (1, 'better-research', 7, 'AT-7-1', 'the whole PBI context', 'success', '2026-12-01T10:05:00Z', '2026-12-01T10:15:00Z', '["a.md"]'),
      (2, 'better-research', 7, 'AT-7-1', 'the whole PBI context again', 'running', '2026-12-02T10:05:00Z', null, null),
      (3, 'planning', 8, null, 'other', 'success', '2026-12-01T10:05:00Z', null, null)`);

    const db = drizzle(pool);
    const items = await db.select(ITEM_ROW_COLUMNS).from(localItem).where(eq(localItem.pbiId, 7));
    const runs = await db.select(RUN_ROW_COLUMNS).from(agentRun).where(eq(agentRun.pbiId, 7)).orderBy(desc(agentRun.id));

    assert.deepEqual(items.map((item) => [item.id, Object.keys(item).includes("body"), item.data, item.heldBy, item.assignee, item.createdAt]), [["AT-7-1", false, { needsWeb: true }, ["no slot"], "agent:better-research", new Date("2026-12-01T10:00:00Z")]]);
    assert.deepEqual(runs.map((run) => [run.id, Object.keys(run).includes("input"), run.outcome, run.startedAt, run.endedAt, run.outputs, run.itemId]), [
      [2, false, "running", new Date("2026-12-02T10:05:00Z"), null, null, "AT-7-1"],
      [1, false, "success", new Date("2026-12-01T10:05:00Z"), new Date("2026-12-01T10:15:00Z"), ["a.md"], "AT-7-1"],
    ]);
  } finally {
    await pool.end();
    await admin.query(`drop schema if exists ${namespace} cascade`).finally(() => admin.end());
  }
});
