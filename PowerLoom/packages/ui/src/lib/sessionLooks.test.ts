import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { RunSession } from "@powerloom/core/src/models/RunSession";
import { sessionFacts } from "./sessionLooks";

function session(overrides: Partial<RunSession> = {}): RunSession {
  return {
    id: "call-1",
    parentId: "main",
    callId: "call-1",
    kind: "subagent",
    name: "gsd-executor",
    description: "Execute plan 02",
    ask: null,
    fullAsk: null,
    model: "claude-sonnet-5-5",
    modelLabel: "Claude Sonnet 5.5",
    costShare: { usd: 11.724, ofRunUsd: 42.74 },
    background: false,
    depth: 1,
    startedAt: new Date("2026-11-25T07:23:17Z"),
    endedAt: new Date("2026-11-25T07:25:17Z"),
    status: "completed",
    summary: null,
    usage: { totalTokens: 69_393, toolUses: 17, durationMs: 120_000 },
    eventCount: 3,
    ...overrides,
  };
}

describe("a session's facts in the Sessions list", () => {
  it("name a sub-agent's model and its share of the run's cost", () => {
    assert.match(sessionFacts(session()), /Claude Sonnet 5\.5 · ≈ \$11\.72$/);
  });

  it("say the model was not recorded, and that the cost share needs it, instead of saying nothing", () => {
    const facts = sessionFacts(session({ model: null, modelLabel: null, costShare: null }));

    assert.match(facts, /model not recorded · cost share needs the model$/);
  });

  it("call the cost part of the run's when the model is known but no run cost was recorded", () => {
    assert.match(sessionFacts(session({ costShare: null })), /Claude Sonnet 5\.5 · cost is part of the run's$/);
  });

  it("leave the main session without a model or a cost share", () => {
    assert.doesNotMatch(sessionFacts(session({ kind: "main", model: null, modelLabel: null, costShare: null })), /model|cost/);
  });

  it("give a background task its model like a sub-agent, or say it was not recorded, and no cost share", () => {
    const unknown = sessionFacts(session({ kind: "background_task", model: null, modelLabel: null, costShare: null }));
    const known = sessionFacts(session({ kind: "background_task", costShare: null }));

    assert.match(unknown, /model not recorded$/);
    assert.match(known, /Claude Sonnet 5\.5$/);
    assert.doesNotMatch(`${unknown} ${known}`, /cost|≈/);
  });
});
