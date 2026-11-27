import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { it } from "node:test";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import type { PowerLoomDb } from "@powerloom/db";
import type { TaskContext } from "../../models/TaskContext";
import { actionOf } from "../testing/grantedUserAction";
import { ChatActionApprover } from "./ChatActionApprover";
import { RunActionApprover } from "./RunActionApprover";

// The approval questions in a real database (the tables as the queries read them), so who asked, about what, and whether an
// answer was used are settled by the queries themselves.
const databaseUrl = process.env.POWERLOOM_ACCESS_TEST_DATABASE_URL;

it("allows one call per approval: the same action and input, by the one who asked, in the database", { skip: !databaseUrl }, async (test) => {
  const target = new URL(databaseUrl!);

  assert.equal(target.hostname, "127.0.0.1");
  assert.equal(target.pathname, "/synthetic_access");

  const namespace = `action_approvals_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: databaseUrl });
  const pool = new Pool({ connectionString: databaseUrl, options: `-c search_path=${namespace}` });
  let created = 0;

  // PowerLoom's run outputs endpoint over the same tables: an item is a row, a step key is taken once.
  const commit = async (body: any) => {
    if (body.stepKey?.startsWith("action-approval-use:")) {
      const taken = await pool.query("insert into agent_commit_step(root_run_id, step_key, result) values ($1, $2, '{}') on conflict do nothing", [body.rootRunId, body.stepKey]);

      return { replayed: taken.rowCount === 0, results: [{ ids: [] }], lines: [] };
    }

    const [item] = body.outputs[0].payload.items;
    const id = `Q-${++created}`;

    await pool.query("insert into local_item(id, vault, kind, assignee, status, data, created_at) values ($1, $2, $3, $4, $5, $6, now())", [id, item.vault ?? "demo", item.kind, item.assignee, item.status, item.data]);

    return { replayed: false, results: [{ ids: [id] }], lines: [] };
  };

  test.mock.method(globalThis, "fetch", async (request: Request) => Response.json(await commit(await request.json())));

  try {
    await admin.query(`create schema ${namespace}`);
    await pool.query("create table local_item(id text primary key, vault text, kind text, assignee text, status text, data jsonb, created_at timestamptz)");
    await pool.query("create table agent_commit_step(root_run_id bigint, step_key text, result jsonb, primary key(root_run_id, step_key))");

    const db = drizzle(pool) as unknown as PowerLoomDb;
    const context = { deps: { db, powerloomUrl: "http://powerloom" }, agent: { id: "planning", label: "Planning" } } as unknown as TaskContext;
    const task = (id: string) => ({ id, vault: "demo", pbiId: null, data: {}, flowExecutionId: null }) as never;
    const run = (taskId = "T-1", runId = 1) => new RunActionApprover(context, task(taskId), runId);
    const action = actionOf("demo", { needsPersonYes: true });
    const answer = (id: string, decision: string) => pool.query("update local_item set status = 'answered', data = data || $2::jsonb where id = $1", [id, { answer: { by: "human", values: { decision } } }]);
    const outcome = async (approver: RunActionApprover | ChatActionApprover, input: object = { id: 7, note: "a" }, called = action) => {
      const asked = await approver.askToRun(called, input);
      const started = asked.ok ? await asked.value.take() : asked;

      return started.ok ? "runs" : (/Q-\d+/.exec(started.error)?.[0] ?? started.error);
    };
    const waitingOn = async (taskId: string) => {
      const approver = run(taskId, 9);

      await approver.holdOpenQuestions();

      return approver.waits().sort();
    };
    const first = run();

    assert.deepEqual(await Promise.all([outcome(first), outcome(first, { note: "a", id: 7 })]), ["Q-1", "Q-1"]);

    await answer("Q-1", "Approve");

    assert.match(await run("T-1", 2).decidedBlock([action]), /Q-1: a person approved/);
    assert.equal(await outcome(run("T-2", 3)), "Q-2", "another task's run asks for itself");
    assert.equal(await outcome(run("T-1", 2), { id: 8, note: "a" }), "Q-3", "another input needs its own yes");
    assert.deepEqual([await waitingOn("T-1"), await waitingOn("T-2"), await waitingOn("T-9")], [["Q-3"], ["Q-2"], []]);

    const changed = { ...action, buildKey: "changed-code" };

    assert.equal(await run("T-1", 2).decidedBlock([changed]), "", "the yes was for the earlier code");
    assert.equal(await outcome(run("T-1", 2), undefined, changed), "Q-4", "a code change needs a new yes");
    assert.equal(await outcome(run("T-1", 2)), "runs");
    assert.equal(await run("T-1", 4).decidedBlock([action]), "");
    assert.equal(await outcome(run("T-1", 4)), "Q-5", "an approval is used once");

    await answer("Q-5", "Reject");

    assert.deepEqual([await outcome(run("T-1", 5)), await outcome(run("T-1", 6))], ["Q-5", "Q-5"]);
    assert.equal(created, 5);

    const chatOf = (chatSessionId: string) => new ChatActionApprover(db, "http://powerloom", { actor: "chat:test", vault: "demo", chatSessionId });
    const chat = chatOf("s1");

    assert.equal(await outcome(chat), "Q-6", "a chat asks for itself");

    await answer("Q-6", "Reject");

    assert.deepEqual([await outcome(chat), await outcome(chat)], ["Q-6", "Q-7"], "a chat is told a rejection once");

    await answer("Q-7", "Approve");

    assert.equal(await outcome(chatOf("s2")), "Q-8", "another session of the same client can't use the yes");
    assert.deepEqual([await outcome(chat), await outcome(chat)], ["runs", "Q-9"]);
  } finally {
    await pool.end();
    await admin.query(`drop schema if exists ${namespace} cascade`).finally(() => admin.end());
  }
});
