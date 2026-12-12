import type { TracePage, UsageStore } from "@agenttools/usage";
import type { RunTurnLimits } from "../models/RunTurnLimits";
import { turnLimitsOf } from "./runTurnLimits";

// The newest events of a run's trace that its page reads (D23); a longer run's other events load by session, when asked for.
export const TRACE_TAIL_EVENTS = 1500;

// The last events of the trace, and with them how many events the whole trace has.
export async function loadRunTraceTail(usage: UsageStore, runId: number): Promise<TracePage> {
  const runIds = [String(runId)];
  const { total } = await usage.traceQuery({ runIds, limit: 0 });

  return usage.traceQuery({ runIds, offset: Math.max(0, total - TRACE_TAIL_EVENTS), limit: TRACE_TAIL_EVENTS });
}

// The run's limits (its `agent` phase) and its sub-agents' turns over the whole run, whatever part of the trace the page shows.
export async function loadRunTurnLimits(usage: UsageStore, runId: number): Promise<RunTurnLimits> {
  const [phase, totals] = await Promise.all([
    usage.traceQuery({ runIds: [String(runId)], types: ["phase"], payloadName: "agent", limit: 1 }),
    usage.subAgentTurns(String(runId)),
  ]);

  return turnLimitsOf(phase.events[0]?.payload, totals);
}
