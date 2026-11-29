import type { StoredTraceEvent } from "@agenttools/usage";
import type { RunTurnLimits } from "../models/RunTurnLimits";
import type { TraceEventPayload } from "../models/TraceEventPayload";
import { SubAgentTurnTotals } from "./SubAgentTurnTotals";

export function runTurnLimitsOf(trace: readonly StoredTraceEvent[]): RunTurnLimits {
  const started = trace.find((event) => event.type === "phase" && (event.payload as TraceEventPayload).name === "agent")?.payload as TraceEventPayload | undefined;
  const totals = subAgentTotalsOf(trace);

  return {
    maxTurns: started?.turnsLimit ?? null,
    subAgentMaxTurns: started?.subAgentTurnsLimit ?? null,
    subAgentTurns: totals.turns,
    subAgents: totals.subAgents,
  };
}

function subAgentTotalsOf(trace: readonly StoredTraceEvent[]): SubAgentTurnTotals {
  const totals = new SubAgentTurnTotals();

  trace.filter((event) => event.type === "sub_agent_turn").forEach((event) => {
    const { subAgentId, turns } = event.payload as TraceEventPayload;

    totals.record(String(subAgentId), Number(turns));
  });

  return totals;
}
