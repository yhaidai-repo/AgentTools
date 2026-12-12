import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { JsonlUsageStore, type StoredTraceEvent, type TracePage, type TraceQuery, type UsageStore } from "@agenttools/usage";
import type { AgentDeps } from "../models/AgentDeps";
import { confluencePagesReadInRun, docsReadInRun } from "../stage";
import { loadPreviousRunFacts } from "./continuationMessage";
import { conversationTrace } from "./conversationTrace";
import type { PreviousRun } from "./models/PreviousRun";

const AT = new Date("2026-12-01T10:00:00Z");

function event(runId: number, seq: number, type: string, payload: Record<string, unknown>): StoredTraceEvent {
  return { runId: String(runId), seq, at: new Date(AT.getTime() + seq * 1000), type, payload };
}

function readDoc(runId: number, seq: number, path: string): StoredTraceEvent {
  return event(runId, seq, "tool_call", { name: "read_doc", callId: `c${runId}-${seq}`, input: { path } });
}

function readPage(runId: number, seq: number, url: string): StoredTraceEvent {
  return event(runId, seq, "tool_call", { name: "read_confluence_page", callId: `c${runId}-${seq}`, input: { url } });
}

function result(runId: number, seq: number, isError: boolean): StoredTraceEvent {
  return event(runId, seq, "tool_result", { callId: `c${runId}-${seq - 1}`, isError, output: "x" });
}

// Run 3 continued run 2, which continued run 1; the db answers each step of the walk up the chain in turn.
function chainOf(...continues: (number | null)[]): AgentDeps["db"] {
  const answers = [...continues];
  const query = { select: () => query, from: () => query, where: async () => [{ continuesRunId: answers.shift() ?? null }] };

  return query as unknown as AgentDeps["db"];
}

interface Conversation {
  deps: AgentDeps;
  queries: TraceQuery[];
}

async function conversationOf(t: { after: (cleanup: () => Promise<void>) => void }, events: StoredTraceEvent[]): Promise<Conversation> {
  const folder = await mkdtemp(join(tmpdir(), "agents-trace-reads-"));
  const store = new JsonlUsageStore(folder);
  const queries: TraceQuery[] = [];
  const spy = { records: (query: Parameters<UsageStore["records"]>[0], limit?: number) => store.records(query, limit), traceQuery: (query: TraceQuery): Promise<TracePage> => { queries.push(query); return store.traceQuery(query); }, trace: () => { throw new Error("The whole trace must not be read."); } };

  t.after(() => rm(folder, { recursive: true, force: true }));
  await store.appendTrace(events);

  return { deps: { db: chainOf(2, 1), usageStore: spy as unknown as UsageStore } as AgentDeps, queries };
}

describe("a conversation's tool calls", () => {
  it("lists the docs read in every run of the chain, once each, oldest run first", async (t) => {
    const { deps, queries } = await conversationOf(t, [readDoc(1, 2, "a.md"), readPage(1, 3, "u1"), readDoc(2, 2, "b.md"), readDoc(3, 2, "a.md"), readDoc(3, 3, "c.md"), readDoc(9, 2, "other-run.md")]);

    assert.deepEqual(await docsReadInRun(deps, 3), ["a.md", "b.md", "c.md"]);
    assert.deepEqual(queries, [{ types: ["tool_call"], toolNames: ["read_doc"], runIds: ["1", "2", "3"] }]);
  });

  it("lists the Confluence pages read without an error, in one read of the chain", async (t) => {
    const { deps, queries } = await conversationOf(t, [readPage(1, 2, "ok"), result(1, 3, false), readPage(2, 2, "broken"), result(2, 3, true), readPage(3, 2, "ok"), readPage(3, 4, "last"), readDoc(3, 6, "a.md"), result(3, 7, false)]);

    assert.deepEqual(await confluencePagesReadInRun(deps, 3), ["ok", "last"]);
    assert.deepEqual(queries.map((query) => query.types), [["tool_call"], ["tool_result"]]);
    assert.ok(queries.every((query) => query.runIds.join() === "1,2,3"));
  });
});

describe("loadPreviousRunFacts", () => {
  const previous = { id: 5, startedAt: AT, outputs: null, commitStartedAt: null, commitCompletedAt: null } as unknown as PreviousRun;

  it("takes the limits from the previous run's agent phase, asking for only that event", async (t) => {
    const { deps, queries } = await conversationOf(t, [event(5, 1, "phase", { name: "context" }), event(5, 2, "phase", { name: "agent", turnsLimit: 30, timeoutMs: 600000, budgetUsd: 2.5 }), event(5, 3, "text", { text: "x" })]);

    const facts = await loadPreviousRunFacts(deps.usageStore, previous);

    assert.deepEqual([facts.maxTurns, facts.timeoutMs, facts.budgetUsd], [30, 600000, 2.5]);
    assert.deepEqual(queries, [{ runIds: ["5"], types: ["phase"], payloadName: "agent", limit: 1 }]);
  });

  it("has no limits when the run recorded no agent phase", async (t) => {
    const { deps } = await conversationOf(t, [event(5, 1, "phase", { name: "context" })]);

    const facts = await loadPreviousRunFacts(deps.usageStore, previous);

    assert.deepEqual([facts.maxTurns, facts.timeoutMs, facts.budgetUsd], [null, null, null]);
  });
});
