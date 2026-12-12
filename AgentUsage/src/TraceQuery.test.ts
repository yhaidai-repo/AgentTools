import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { Pool } from "pg";
import type { StoredTraceEvent } from "./models/StoredTraceEvent";
import type { UsageStore } from "./models/UsageStore";
import { JsonlUsageStore } from "./stores/JsonlUsageStore";
import { PostgresUsageStore } from "./stores/PostgresUsageStore";

const AT = new Date("2026-12-01T10:00:00Z");

function event(runId: string, seq: number, type: string, payload: Record<string, unknown>): StoredTraceEvent {
  return { runId, seq, at: new Date(AT.getTime() + seq * 1000), type, payload };
}

function runEvents(runId: string): StoredTraceEvent[] {
  return [
    event(runId, 1, "phase", { name: "agent", turnsLimit: 5 }),
    event(runId, 2, "phase", { name: "context" }),
    event(runId, 3, "tool_call", { name: "read_doc", callId: "c1", input: { path: "a.md" } }),
    event(runId, 4, "tool_result", { callId: "c1", isError: false, output: "text" }),
    event(runId, 5, "tool_call", { name: "read_confluence_page", callId: "c2", input: { url: "u" } }),
    event(runId, 6, "tool_result", { callId: "c2", isError: true, output: "failed" }),
    event(runId, 7, "tool_call", { name: "other", callId: "c3", sessionId: "s1" }),
    event(runId, 8, "text", { text: "done", sessionId: "s1" }),
  ];
}

function subAgentEvents(runId: string, otherAgentTurns: number): StoredTraceEvent[] {
  return [
    event(runId, 15, "sub_agent_turn", { subAgentId: "a", turns: 4, maxTurns: 200 }),
    event(runId, 10, "sub_agent_turn", { subAgentId: "a", turns: 1, maxTurns: 200 }),
    event(runId, 11, "sub_agent_turn", { subAgentId: "b", turns: 1, maxTurns: 200 }),
    event(runId, 12, "sub_agent_turn", { subAgentId: "a", turns: 5, maxTurns: 200 }),
    event(runId, 13, "sub_agent_turn", { subAgentId: "b", turns: 3, maxTurns: 200 }),
    event(runId, 14, "sub_agent_turn", { subAgentId: "c", turns: otherAgentTurns, maxTurns: 200 }),
  ];
}

function seqs(page: { events: StoredTraceEvent[] }): string[] {
  return page.events.map((found) => `${found.runId.slice(0, 1)}${found.seq}`);
}

async function assertQueries(store: UsageStore, first: string, second: string): Promise<void> {
  const everything = await store.traceQuery({ runIds: [first] });

  assert.deepEqual([seqs(everything), everything.total], [["a1", "a2", "a3", "a4", "a5", "a6", "a7", "a8"], 8]);

  const phases = await store.traceQuery({ runIds: [first], types: ["phase"] });
  assert.deepEqual([seqs(phases), phases.total], [["a1", "a2"], 2]);

  const agentPhase = await store.traceQuery({ runIds: [first], types: ["phase"], payloadName: "agent", limit: 1 });
  assert.deepEqual([seqs(agentPhase), agentPhase.total, agentPhase.events[0].payload.turnsLimit], [["a1"], 1, 5]);

  const calls = await store.traceQuery({ runIds: [first], types: ["tool_call"], limit: 1 });
  assert.deepEqual([seqs(calls), calls.total], [["a3"], 3]);

  const page = await store.traceQuery({ runIds: [first], offset: 2, limit: 3 });
  assert.deepEqual([seqs(page), page.total], [["a3", "a4", "a5"], 8]);

  const count = await store.traceQuery({ runIds: [first], limit: 0 });
  assert.deepEqual([count.events, count.total], [[], 8]);

  const pastEnd = await store.traceQuery({ runIds: [first], offset: 20, limit: 5 });
  assert.deepEqual([pastEnd.events, pastEnd.total], [[], 8]);

  const reads = ["read_doc", "read_confluence_page"];
  assert.deepEqual(seqs(await store.traceQuery({ runIds: [first, second], types: ["tool_call"], toolNames: reads })), ["a3", "a5", "b3", "b5"]);
  assert.deepEqual(seqs(await store.traceQuery({ runIds: [second, first], toolNames: ["read_doc"] })), ["b3", "a3"]);
  assert.deepEqual(seqs(await store.traceQuery({ runIds: [first], toolNames: ["read_doc"], types: ["tool_result"] })), []);

  const failed = await store.traceQuery({ runIds: [first, second], types: ["tool_result"], isError: true });
  assert.deepEqual([seqs(failed), failed.events[0].payload.callId], [["a6", "b6"], "c2"]);

  const after = await store.traceQuery({ runIds: [first], afterSeq: 6 });
  assert.deepEqual([seqs(after), after.total], [["a7", "a8"], 2]);
  assert.deepEqual(seqs(await store.traceQuery({ runIds: [first], sessionId: "s1" })), ["a7", "a8"]);
  assert.deepEqual(seqs(await store.traceQuery({ runIds: [first, first], types: ["text"] })), ["a8"]);
  assert.deepEqual(await store.traceQuery({ runIds: [] }), { events: [], total: 0 });
  assert.deepEqual(await store.traceQuery({ runIds: ["never-ran"] }), { events: [], total: 0 });
  assert.ok((await store.traceQuery({ runIds: [first], limit: 1 })).events[0].at instanceof Date);
}

async function assertSubAgentTurns(store: UsageStore, first: string, second: string): Promise<void> {
  assert.deepEqual(await store.subAgentTurns(first), { subAgents: 3, turns: 4 + 3 + 7 });
  assert.deepEqual(await store.subAgentTurns(second), { subAgents: 3, turns: 4 + 3 + 100 });
  assert.deepEqual(await store.subAgentTurns("never-ran"), { subAgents: 0, turns: 0 });
}

describe("traceQuery", () => {
  it("filters, counts and pages a trace in the file store", async (t) => {
    const folder = await mkdtemp(join(tmpdir(), "usage-trace-query-"));
    t.after(() => rm(folder, { recursive: true, force: true }));
    const store = new JsonlUsageStore(folder);

    await store.appendTrace([...runEvents("a-synthetic"), ...runEvents("b-synthetic"), ...subAgentEvents("c-synthetic", 7), ...subAgentEvents("d-synthetic", 100)]);
    await assertQueries(store, "a-synthetic", "b-synthetic");
    await assertSubAgentTurns(store, "c-synthetic", "d-synthetic");
  });

  const databaseUrl = process.env.AGENT_USAGE_TEST_DATABASE_URL;

  it("filters, counts and pages a trace in PostgreSQL the same way", { skip: !databaseUrl }, async () => {
    // Only set this variable for a disposable local test database; never use an application database.
    assert.equal(new URL(databaseUrl!).hostname, "127.0.0.1");
    const pool = new Pool({ connectionString: databaseUrl });
    const store = new PostgresUsageStore(pool);
    const suffix = randomUUID();
    const first = `a-${suffix}`;
    const second = `b-${suffix}`;
    const third = `c-${suffix}`;
    const fourth = `d-${suffix}`;

    try {
      await store.ensureSchema();
      await store.appendTrace([...runEvents(second), ...runEvents(first), ...subAgentEvents(third, 7), ...subAgentEvents(fourth, 100)]);
      await assertQueries(store, first, second);
      await assertSubAgentTurns(store, third, fourth);
    } finally {
      await pool.query("DELETE FROM agent_usage.run_event WHERE run_id = ANY($1::text[])", [[first, second, third, fourth]]).finally(() => pool.end());
    }
  });
});
