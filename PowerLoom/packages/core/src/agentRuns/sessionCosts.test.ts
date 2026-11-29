import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PriceBook, type StoredTraceEvent } from "@agenttools/usage";
import { runSessionsOf } from "./runSessions";
import { estimateSessionCosts } from "./sessionCosts";

const PRICES = new PriceBook([{ model: "test-model", from: "2000-01-01", inputPerMTok: 0, outputPerMTok: 10, cacheReadPerMTok: 1, cacheWritePerMTok: 2 }], null);

let seq = 0;

function event(type: string, payload: Record<string, unknown>): StoredTraceEvent {
  seq += 1;

  return { runId: "7", seq, at: new Date(seq * 1000), type, payload };
}

function progress(sessionId: string, totalTokens: number, toolUses: number, model: string | null): StoredTraceEvent {
  return event("session_progress", { sessionId, totalTokens, toolUses, durationMs: 1, model });
}

function started(sessionId: string, kind: string): StoredTraceEvent {
  return event("session_start", { sessionId, parentSessionId: null, kind, name: null, description: "", taskId: "t", background: false, inferred: false });
}

describe("estimateSessionCosts", () => {
  it("prices a sub-agent's progress at its model, as the budget guard estimates a running sub-agent", () => {
    const trace = runSessionsOf([started("a", "subagent"), progress("a", 1_000_000, 1, "test-model"), progress("a", 2_000_000, 3, "test-model")], false);

    const costed = estimateSessionCosts(trace, PRICES);

    assert.equal(costed.sessions.find((session) => session.id === "a")?.estimatedCostUsd, 29);
  });

  it("gives no estimate for the main session, a background task or a sub-agent whose model is unknown", () => {
    const trace = runSessionsOf([started("a", "subagent"), progress("a", 1000, 1, null), started("b", "background_task"), progress("b", 1000, 1, "test-model")], false);

    const costed = estimateSessionCosts(trace, PRICES);

    assert.deepEqual(costed.sessions.map((session) => [session.id, session.estimatedCostUsd]), [["main", null], ["a", null], ["b", null]]);
  });

  it("keeps the events as they were", () => {
    const trace = runSessionsOf([started("a", "subagent")], false);

    assert.equal(estimateSessionCosts(trace, PRICES).events, trace.events);
  });
});
