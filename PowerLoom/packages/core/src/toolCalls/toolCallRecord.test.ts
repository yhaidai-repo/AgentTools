import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { createDb, type PowerLoomDb } from "@powerloom/db";
import { sql } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import type { CommandContext } from "../models/CommandContext";
import { listToolCallsCommand } from "../commands/listToolCallsCommand";
import { loadToolCalls, loadToolFailureCounts } from "./toolCallRecord";

// Against a real Postgres (opt-in: POWERLOOM_TEST_PG_URL names an empty throwaway database): the table is the migration's, the queries the ones the Tools tab and
// the MCP tool run. Without it the tests skip; the query's shape is checked either way.
const url = process.env.POWERLOOM_TEST_PG_URL;
const VAULT = "demo";
const MINUTE = 60_000;

describe("the tool call queries' shape", () => {
  const builder = { select: () => builder, from: () => builder, where: (condition: unknown) => { captured = condition; return builder; }, groupBy: () => builder, having: (condition: unknown) => { havingClause = condition; return builder; }, orderBy: () => builder, limit: async () => [] };
  let captured: unknown;
  let havingClause: unknown;
  const db = builder as unknown as PowerLoomDb;
  const since = new Date("2026-11-01T00:00:00Z");

  it("narrows by the vault and period, and by every filter given", async () => {
    await loadToolCalls(db, { vault: VAULT, since, tool: "run_command", agent: "planning", runId: 7, outcome: "error" }, 10);

    const { sql: text, params } = new PgDialect().sqlToQuery(captured as ReturnType<typeof sql>);

    assert.match(text, /"vault" = \$1.*"called_at" >= \$2.*"tool" = \$3.*"agent_id" = \$4.*"run_id" = \$5.*"ok" = \$6/);
    assert.deepEqual(params.slice(0, 1).concat(params.slice(2)), [VAULT, "run_command", "planning", 7, false]);
  });

  it("leaves out the filters that are not given, and 'any' outcome", async () => {
    await loadToolCalls(db, { vault: VAULT, since, outcome: "any" }, 10);

    const { sql: text } = new PgDialect().sqlToQuery(captured as ReturnType<typeof sql>);

    assert.doesNotMatch(text, /"tool" =|"agent_id" =|"run_id" =|"ok" =/);
  });

  it("keeps only the failing tools when asked", async () => {
    await loadToolFailureCounts(db, { vault: VAULT, since }, 5, true);

    assert.match(new PgDialect().sqlToQuery(havingClause as ReturnType<typeof sql>).sql, /count\(\*\) FILTER \(WHERE NOT "run_tool_call"\."ok"\) > 0/);
  });
});

describe("the tool call record on a real Postgres", { skip: !url }, () => {
  let db: PowerLoomDb;
  let close: () => Promise<void>;
  const context = () => ({ db, actor: "claude-code" }) as unknown as CommandContext;
  const at = (minutesAgo: number) => new Date(Date.now() - minutesAgo * MINUTE);

  before(async () => {
    const created = createDb(url);

    db = created.db;
    close = () => created.pool.end();
    await db.execute(sql`create table vault (name text primary key)`);
    await db.execute(sql`create table run_tool_call (id bigserial primary key, vault text not null references vault(name), agent_id text not null, run_id bigint not null, tool text not null, ok boolean not null, duration_ms integer not null, error text null, called_at timestamptz not null)`);
    await db.execute(sql`create index run_tool_call_failed_tool_called_idx on run_tool_call (tool, called_at) where NOT ok`);
    await db.execute(sql`create index run_tool_call_vault_called_idx on run_tool_call (vault, called_at)`);
    await db.execute(sql`create index run_tool_call_run_idx on run_tool_call (run_id)`);
    await db.execute(sql`insert into vault values (${VAULT}), ('other')`);

    const rows = [
      [VAULT, "planning", 1, "run_command", true, 30, null, at(50)],
      [VAULT, "planning", 1, "run_command", false, 900, "Sandbox is not open", at(40)],
      [VAULT, "planning", 1, "sandbox_open", false, 10, "no sandbox tools", at(45)],
      [VAULT, "research", 2, "read_doc", true, 5, null, at(30)],
      [VAULT, "research", 2, "run_command", false, 70, "TLS handshake eof", at(20)],
      [VAULT, "research", 3, "run_command", false, 70, "too old", at(60 * 24 * 40)],
      ["other", "planning", 4, "run_command", false, 1, "another vault", at(10)],
    ] as const;

    for (const row of rows) {
      await db.execute(sql`insert into run_tool_call (vault, agent_id, run_id, tool, ok, duration_ms, error, called_at) values (${row[0]}, ${row[1]}, ${row[2]}, ${row[3]}, ${row[4]}, ${row[5]}, ${row[6]}, ${row[7]})`);
    }
  });

  after(async () => {
    await close?.();
  });

  it("counts each tool's calls and failures in the period and vault, the most failed first", async () => {
    const counts = await loadToolFailureCounts(db, { vault: VAULT, since: at(60 * 24) }, 10);

    assert.deepEqual(counts.map((row) => [row.tool, row.calls, row.failed]), [["run_command", 3, 2], ["sandbox_open", 1, 1], ["read_doc", 1, 0]]);
    assert.ok(counts[0]!.lastFailedAt instanceof Date);
    assert.equal(counts[2]!.lastFailedAt, null);
  });

  it("keeps only the failing tools, and the latest failure of each", async () => {
    const counts = await loadToolFailureCounts(db, { vault: VAULT, since: at(60 * 24) }, 10, true);

    assert.deepEqual(counts.map((row) => row.tool), ["run_command", "sandbox_open"]);
    assert.ok(Math.abs(counts[0]!.lastFailedAt!.getTime() - at(20).getTime()) < 5_000);
  });

  it("filters the calls by tool, agent, run and outcome, newest first", async () => {
    const failedCommands = await loadToolCalls(db, { vault: VAULT, since: at(60 * 24), tool: "run_command", outcome: "error" }, 10);
    const ofRunOne = await loadToolCalls(db, { vault: VAULT, since: at(60 * 24), runId: 1 }, 10);
    const research = await loadToolCalls(db, { vault: VAULT, since: at(60 * 24), agent: "research", outcome: "ok" }, 10);

    assert.deepEqual(failedCommands.map((call) => call.error), ["TLS handshake eof", "Sandbox is not open"]);
    assert.deepEqual(ofRunOne.map((call) => call.tool), ["run_command", "sandbox_open", "run_command"]);
    assert.deepEqual(research.map((call) => call.tool), ["read_doc"]);
  });

  it("the tool_calls command answers the per-tool counts and the latest calls with a run reference", async () => {
    const outcome = await listToolCallsCommand.run(context(), listToolCallsCommand.input.parse({ vault: VAULT, period: "30d", outcome: "error", limit: 2 }));

    assert.equal(outcome.ok, true);

    const { perTool, calls } = (outcome as { value: { perTool: { tool: string; failed: number }[]; calls: { run: string; outcome: string; error: string | null }[] } }).value;

    assert.deepEqual(perTool.map((row) => [row.tool, row.failed]), [["run_command", 2], ["sandbox_open", 1]]);
    assert.equal(calls.length, 2);
    assert.ok(calls.every((call) => call.outcome === "error" && call.error !== null && /^RUN-/.test(call.run)));
  });

  it("serves failures per tool from the partial index", async () => {
    await db.execute(sql`set enable_seqscan = off`);

    const plan = await db.execute(sql`explain select tool, count(*) from run_tool_call where NOT ok and called_at >= now() - interval '7 days' group by tool`);

    assert.match(JSON.stringify(plan.rows), /run_tool_call_failed_tool_called_idx/);
  });
});
