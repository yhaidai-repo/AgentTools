import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { StoredTraceEvent, TraceQuery } from "@agenttools/usage";
import type { ActionContext } from "../models/ActionContext";
import { getRunEventsAction } from "./getRunEventsAction";
import { runAction } from "./runAction";

// A run found in the vault, with an empty trace; the trace asked for is recorded.
function tracing(traced: string[], queries: TraceQuery[] = [], found: StoredTraceEvent[] = [], total = found.length): ActionContext {
  const query = { select: () => query, from: () => query, leftJoin: () => query, where: async () => [{ run: {}, task: null }] };
  const usage = { traceQuery: async (asked: TraceQuery) => { traced.push(...asked.runIds); queries.push(asked); return { events: found, total }; } };

  return { actor: "agent", db: query, usage } as unknown as ActionContext;
}

describe("run_events", () => {
  it("reads the run named by run, and still by its old name id", async () => {
    const traced: string[] = [];

    await runAction(getRunEventsAction, tracing(traced), { run: 2716, vault: "work-projects" });
    await runAction(getRunEventsAction, tracing(traced), { id: 2717, vault: "work-projects" });

    assert.deepEqual(traced, ["2716", "2717"]);
  });

  it("asks for the run when neither run nor id is given", async () => {
    const traced: string[] = [];

    const outcome = await runAction(getRunEventsAction, tracing(traced), { vault: "work-projects" });

    assert.deepEqual(outcome, { ok: false, error: "Name the run: run, e.g. 2716 for RUN-2716." });
    assert.equal(traced.length, 0);
  });

  it("asks the store for the kind, the offset and the limit, and answers its total", async () => {
    const queries: TraceQuery[] = [];
    const found = [{ runId: "2716", seq: 41, at: new Date("2026-12-01T10:00:00Z"), type: "tool_call", payload: { name: "read_doc", callId: "c1", input: { path: "a.md" } } }];

    const outcome = await runAction(getRunEventsAction, tracing([], queries, found, 900), { run: 2716, vault: "work-projects", kind: "tool_call", offset: 40, limit: 1 });

    assert.deepEqual(queries, [{ runIds: ["2716"], types: ["tool_call"], offset: 40, limit: 1 }]);
    assert.ok(outcome.ok);
    assert.equal(outcome.value.total, 900);
    assert.deepEqual(outcome.value.events.map((entry) => [entry.seq, entry.type, entry.name]), [[41, "tool_call", "read_doc"]]);
  });

  it("reads every type when no kind is named", async () => {
    const queries: TraceQuery[] = [];

    await runAction(getRunEventsAction, tracing([], queries), { run: 2716, vault: "work-projects" });

    assert.equal(queries[0].types, undefined);
    assert.equal(queries[0].offset, 0);
  });
});
