import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { it } from "node:test";
import type { UsageStore } from "@agenttools/usage";
import type { PowerLoomDb } from "@powerloom/db";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { loadReviewDetail, loadReviewRows } from "./reviews";

const databaseUrl = process.env.POWERLOOM_ACCESS_TEST_DATABASE_URL;

const TABLES = [
  `create table pull_request(id integer primary key, repo_id text not null, repo_name text not null, title text not null, description_md text, author text, source_ref text not null, target_ref text not null,
    source_commit text not null, target_commit text, iteration integer not null default 1, is_draft boolean not null default false, work_item_ids jsonb not null default '[]', url text not null, vault text not null,
    is_listed boolean not null default true, origin text not null default 'sync', ado_created_at timestamptz, synced_at timestamptz not null default now())`,
  `create table code_review(pr_id integer primary key, status text not null default 'active', closed_reason text, reviewed_commit text, reviewed_iteration integer, summary_md text, details jsonb, seen_comments jsonb,
    reviewed_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now())`,
  `create table local_item(id text primary key, kind text not null, pbi_id integer, parent_id text, flow_execution_id text, title text not null, status text not null, assignee text not null, body text, data jsonb,
    resolution text, held_by jsonb not null default '[]', handed_on_at timestamptz, attempts integer not null default 0, start_over boolean not null default false, priority smallint, created_by_run bigint,
    vault_path text, vault text, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), closed_at timestamptz)`,
  `create table agent_run(id bigserial primary key, stage text not null, pbi_id integer, item_id text, prompt_version text, model text, started_at timestamptz not null default now(), ended_at timestamptz,
    outcome text not null default 'running', error text, input text, outputs jsonb, conversation_id uuid, continues_run_id bigint, parent_run_id bigint, commit_root_run_id bigint, commit_started_at timestamptz,
    commit_completed_at timestamptz)`,
  `create table review_comment(id text primary key, pr_id integer not null, run_id bigint, commit text not null, file_path text not null, start_line integer not null, end_line integer not null,
    severity text not null, category text, body_md text not null, code_snippet text not null, snippet_start_line integer not null, status text not null default 'open', answer_md text, answered_at timestamptz,
    agent_reply_md text, created_at timestamptz not null default now(), updated_at timestamptz not null default now())`,
  "create table work_item(ado_id integer primary key, type text not null, title text not null, ado_state text not null, pipeline_status text not null, vault text not null)",
  "create table flow_execution(id text primary key, definition jsonb not null)",
  "create table pr_comment_work_item(pr_id integer not null, work_item_id integer not null)",
  "create table fix_task_work_item(task_id text not null, work_item_id integer not null)",
];

const SEEDS = [
  `insert into pull_request(id, repo_id, repo_name, title, description_md, source_ref, target_ref, source_commit, url, vault, iteration, work_item_ids, ado_created_at) values
    (1, 'r', 'repo', 'Old PR', 'the long description', 'refs/heads/a', 'refs/heads/main', 'c1', 'u1', 'v', 2, '[10]', '2026-12-01T08:00:00Z'),
    (2, 'r', 'repo', 'New PR', 'another description', 'refs/heads/b', 'refs/heads/main', 'c2', 'u2', 'v', 1, '[]', '2026-12-02T08:00:00Z'),
    (3, 'r', 'repo', 'Other vault', 'x', 'refs/heads/c', 'refs/heads/main', 'c3', 'u3', 'other', 1, '[]', '2026-12-03T08:00:00Z')`,
  `insert into code_review(pr_id, status, reviewed_commit, reviewed_iteration, summary_md, details, seen_comments, reviewed_at) values
    (1, 'active', 'c0', 1, 'the long summary', '{"agent":"better-review"}', '["t:1"]', '2026-12-05T08:00:00Z'),
    (2, 'closed', null, null, null, null, null, null),
    (3, 'active', null, null, null, null, null, null)`,
  `insert into local_item(id, kind, title, status, assignee, body, data, created_at) values
    ('RT-1', 'review', 'Review PR 1', 'done', 'agent:code-review', 'the brief of the first task', '{"prId":1,"trigger":"flow"}', '2026-12-05T07:00:00Z'),
    ('RT-2', 'review', 'Review PR 1 again', 'in-progress', 'agent:code-review', 'the brief of the second task', '{"prId":1}', '2026-12-06T07:00:00Z'),
    ('RT-3', 'review', 'Review PR 2', 'open', 'agent:code-review', 'brief', '{"prId":2}', '2026-12-06T08:00:00Z'),
    ('PT-1', 'planning', 'Not a review', 'done', 'agent:planning', 'brief', '{"prId":1}', '2026-12-06T09:00:00Z')`,
  `insert into agent_run(id, stage, item_id, input, started_at) values
    (10, 'code-review', 'RT-1', 'the whole review context of the first run', '2026-12-05T07:05:00Z'),
    (11, 'code-review', 'RT-2', 'the whole review context of the second run', '2026-12-06T07:05:00Z'),
    (12, 'code-review', 'RT-3', 'context', '2026-12-06T08:05:00Z'),
    (13, 'planning', 'PT-1', 'context', '2026-12-06T09:05:00Z')`,
  `insert into review_comment(id, pr_id, commit, file_path, start_line, end_line, severity, body_md, code_snippet, snippet_start_line, status) values
    ('RC-1-2', 1, 'c0', 'b.cs', 5, 5, 'blocker', 'b', 's', 5, 'open'),
    ('RC-1-1', 1, 'c0', 'a.cs', 9, 9, 'nit', 'n', 's', 9, 'answered'),
    ('RC-1-3', 1, 'c0', 'a.cs', 2, 2, 'minor', 'm', 's', 2, 'fixed')`,
  `insert into work_item(ado_id, type, title, ado_state, pipeline_status, vault) values (20, 'Bug', 'Linked bug', 'Active', 'new', 'v'), (21, 'Bug', 'Finished bug', 'Closed', 'new', 'v')`,
  "insert into pr_comment_work_item(pr_id, work_item_id) values (1, 20), (1, 21)",
];

const NO_USAGE = { records: async () => [] } as unknown as UsageStore;

// The list and the page read their texts from the query only as far as they draw them: the long ones are not selected.
it("lists the vault's reviews newest first without the PR description, the review summary and details, and reads a review without its tasks' bodies and its runs' input", { skip: !databaseUrl }, async () => {
  const target = new URL(databaseUrl!);
  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/synthetic_access");
  const namespace = `reviewcols_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: databaseUrl });
  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${namespace}` });

  try {
    await admin.query(`create schema ${namespace}`);

    for (const statement of [...TABLES, ...SEEDS]) {
      await pool.query(statement);
    }

    const db = drizzle(pool) as unknown as PowerLoomDb;
    const rows = await loadReviewRows(db, "v");

    assert.deepEqual(rows.map((row) => [row.pr.id, row.state, row.comments, row.newPushes, row.hasNewCommits]), [
      [1, "reviewing", { open: 1, answered: 1, blocking: 1, total: 3 }, 1, true],
      [2, "queued", { open: 0, answered: 0, blocking: 0, total: 0 }, null, false],
    ]);
    assert.deepEqual(rows.map((row) => [row.pr.title, row.pr.workItemIds, row.pr.adoCreatedAt, row.review.status, row.review.reviewedCommit, row.review.reviewedAt]), [
      ["Old PR", [10], new Date("2026-12-01T08:00:00Z"), "active", "c0", new Date("2026-12-05T08:00:00Z")],
      ["New PR", [], new Date("2026-12-02T08:00:00Z"), "closed", null, null],
    ]);
    assert.deepEqual(rows.map((row) => [Object.keys(row.pr).includes("descriptionMd"), ["summaryMd", "details", "seenComments"].some((column) => Object.keys(row.review).includes(column))]), [[false, false], [false, false]]);

    const detail = await loadReviewDetail(db, NO_USAGE, 1, "v");

    assert.equal(detail?.pr.descriptionMd, "the long description");
    assert.equal(detail?.review.summaryMd, "the long summary");
    assert.deepEqual(detail?.review.details, { agent: "better-review" });
    assert.deepEqual(detail?.tasks.map((task) => [task.id, Object.keys(task).includes("body"), task.data]), [["RT-2", false, { prId: 1 }], ["RT-1", false, { prId: 1, trigger: "flow" }]]);
    assert.deepEqual(detail?.runs.map(({ run }) => [run.id, run.itemId, Object.keys(run).includes("input"), run.startedAt]), [[11, "RT-2", false, new Date("2026-12-06T07:05:00Z")], [10, "RT-1", false, new Date("2026-12-05T07:05:00Z")]]);
    assert.deepEqual(detail?.allComments.map((comment) => comment.id), ["RC-1-3", "RC-1-1", "RC-1-2"]);
    assert.deepEqual(detail?.linkedWorkItems.map((item) => item.title), ["Linked bug"]);
    assert.equal(await loadReviewDetail(db, NO_USAGE, 3, "v"), null);
  } finally {
    await pool.end();
    await admin.query(`drop schema if exists ${namespace} cascade`).finally(() => admin.end());
  }
});
