import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PriceBook, type StoredTraceEvent } from "@agenttools/usage";
import { runSessionsOf } from "./runSessions";
import { splitRunCostBySession } from "./sessionCostShares";

const PRICES = new PriceBook([{ model: "test-model", from: "2000-01-01", inputPerMTok: 0, outputPerMTok: 10, cacheReadPerMTok: 1, cacheWritePerMTok: 2 }], null);

let seq = 0;

function event(type: string, payload: Record<string, unknown>): StoredTraceEvent {
  seq += 1;

  return { runId: "7", seq, at: new Date(Date.UTC(2026, 10, 1) + seq * 1000), type, payload };
}

function progress(sessionId: string, totalTokens: number, toolUses: number, model: string | null): StoredTraceEvent {
  return event("session_progress", { sessionId, totalTokens, toolUses, durationMs: 1, model });
}

function started(sessionId: string, kind: string): StoredTraceEvent {
  return event("session_start", { sessionId, parentSessionId: null, kind, name: null, description: "", taskId: "t", background: false, inferred: false });
}

// 1M output tokens at 10 $/MTok: a turn of the main session that weighs 10.
function mainTurn(extra: Record<string, unknown> = {}): StoredTraceEvent {
  return event("usage", { model: "test-model", inputTokens: 0, outputTokens: 1_000_000, cacheReadTokens: 0, cacheWriteTokens: 0, ...extra });
}

// Weighs 13 (output 10 + cache read 1 + cache write 2) and 29 after its second step.
function twoSubAgents(): StoredTraceEvent[] {
  return [
    started("a", "subagent"),
    progress("a", 1_000_000, 1, "test-model"),
    progress("a", 2_000_000, 3, "test-model"),
    started("b", "subagent"),
    progress("b", 1_000_000, 1, "test-model"),
  ];
}

function shareOf(trace: ReturnType<typeof splitRunCostBySession>, id: string): number | undefined {
  return trace.sessions.find((session) => session.id === id)?.costShare?.usd;
}

describe("splitRunCostBySession", () => {
  it("splits the run's cost by weight so the sub-agents' shares and the main session's part add up to it", () => {
    const trace = runSessionsOf([...twoSubAgents(), mainTurn()], false);

    const split = splitRunCostBySession(trace, 104, PRICES);
    const subAgents = (shareOf(split, "a") ?? 0) + (shareOf(split, "b") ?? 0);

    assert.equal(shareOf(split, "a"), 58);
    assert.equal(shareOf(split, "b"), 26);
    assert.equal(subAgents + (104 * 10) / 52, 104);
    assert.deepEqual(split.sessions.find((session) => session.id === "a")?.costShare, { usd: 58, ofRunUsd: 104 });
  });

  it("leaves the result's correction, which holds the sub-agents' usage, out of the main session's weight", () => {
    const trace = runSessionsOf([...twoSubAgents(), mainTurn(), mainTurn({ correction: true, outputTokens: 50_000_000 })], false);

    assert.equal(shareOf(splitRunCostBySession(trace, 104, PRICES), "a"), 58);
  });

  it("gives no share without a recorded run cost", () => {
    const split = splitRunCostBySession(runSessionsOf(twoSubAgents(), false), null, PRICES);

    assert.deepEqual(split.sessions.map((session) => session.costShare), [null, null, null]);
  });

  it("gives no share to the main session, a background task or a sub-agent whose model is unknown", () => {
    const trace = runSessionsOf([started("a", "subagent"), progress("a", 1000, 1, null), started("b", "background_task"), progress("b", 1000, 1, "test-model"), mainTurn()], false);

    const split = splitRunCostBySession(trace, 50, PRICES);

    assert.deepEqual(split.sessions.map((session) => [session.id, session.costShare]), [["main", null], ["a", null], ["b", null]]);
  });

  it("weighs a sub-agent that holds its own usage (a Codex run's) by that usage, and keeps it out of the main session's weight", () => {
    const codexSubAgent = event("usage", { sessionId: "c", model: "test-model", inputTokens: 0, outputTokens: 3_000_000, cacheReadTokens: 0, cacheWriteTokens: 0 });
    const trace = runSessionsOf([started("c", "subagent"), codexSubAgent, mainTurn()], false);

    const split = splitRunCostBySession(trace, 40, PRICES);

    assert.equal(trace.sessions.find((session) => session.id === "c")?.model, "test-model");
    assert.deepEqual(split.sessions.find((session) => session.id === "c")?.costShare, { usd: 30, ofRunUsd: 40 });
  });

  it("keeps the events as they were", () => {
    const trace = runSessionsOf([started("a", "subagent")], false);

    assert.equal(splitRunCostBySession(trace, 5, PRICES).events, trace.events);
  });
});
