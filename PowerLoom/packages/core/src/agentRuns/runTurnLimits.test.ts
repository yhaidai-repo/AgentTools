import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { StoredTraceEvent } from "@agenttools/usage";
import { runTurnLimitsOf } from "./runTurnLimits";

function event(seq: number, type: string, payload: Record<string, unknown>): StoredTraceEvent {
  return { runId: "7", seq, at: new Date(), type, payload };
}

describe("run turn limits", () => {
  it("reads the run's limits from its agent phase and adds up each sub-agent's latest turns", () => {
    const trace = [
      event(1, "phase", { name: "agent", turnsLimit: 300, subAgentTurnsLimit: 200 }),
      event(2, "sub_agent_turn", { subAgentId: "a", turns: 1 }),
      event(3, "sub_agent_turn", { subAgentId: "b", turns: 1 }),
      event(4, "sub_agent_turn", { subAgentId: "a", turns: 2 }),
    ];

    assert.deepEqual(runTurnLimitsOf(trace), { maxTurns: 300, subAgentMaxTurns: 200, subAgentTurns: 3, subAgents: 2 });
  });

  it("knows no limit of a trace that never told one, and no sub-agent of a run without them", () => {
    assert.deepEqual(runTurnLimitsOf([event(1, "text", { text: "hi" })]), { maxTurns: null, subAgentMaxTurns: null, subAgentTurns: 0, subAgents: 0 });
  });
});
