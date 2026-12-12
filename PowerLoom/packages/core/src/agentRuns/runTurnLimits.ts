import type { StoredTraceEvent, SubAgentTurnTotals } from "@agenttools/usage";
import type { RunTurnLimits } from "../models/RunTurnLimits";
import type { TraceEventPayload } from "../models/TraceEventPayload";
import { SubAgentTurnTotals as LatestTurns } from "./SubAgentTurnTotals";

export function runTurnLimitsOf(trace: readonly StoredTraceEvent[]): RunTurnLimits {
  const started = trace.find((event) => event.type === "phase" && (event.payload as TraceEventPayload).name === "agent")?.payload as TraceEventPayload | undefined;

  return turnLimitsOf(started, subAgentTotalsOf(trace));
}

// The limits an `agent` phase set and what the sub-agents took, however the totals were counted.
export function turnLimitsOf(agentPhase: TraceEventPayload | undefined, totals: SubAgentTurnTotals): RunTurnLimits {
  return {
    maxTurns: agentPhase?.turnsLimit ?? null,
    subAgentMaxTurns: agentPhase?.subAgentTurnsLimit ?? null,
    subAgentTurns: totals.turns,
    subAgents: totals.subAgents,
  };
}

function subAgentTotalsOf(trace: readonly StoredTraceEvent[]): SubAgentTurnTotals {
  const totals = new LatestTurns();

  trace.filter((event) => event.type === "sub_agent_turn").forEach((event) => {
    const { subAgentId, turns } = event.payload as TraceEventPayload;

    totals.record(String(subAgentId), Number(turns));
  });

  return { subAgents: totals.subAgents, turns: totals.turns };
}
