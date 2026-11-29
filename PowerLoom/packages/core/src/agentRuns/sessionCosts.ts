import { PriceBook, SubSessionSpend, type StoredTraceEvent } from "@agenttools/usage";
import type { RunSession } from "../models/RunSession";
import type { RunSessionTrace } from "../models/RunSessionTrace";

let sharedPrices: PriceBook | null = null;

/** The trace's sessions with each sub-agent's estimated spend: its progress events priced at its model, as the budget guard prices running sub-agents. Server side only (PriceBook reads its prices from a file). */
export function estimateSessionCosts(trace: RunSessionTrace, prices: PriceBook = bundledPrices()): RunSessionTrace {
  const sessions = trace.sessions.map((session) => ({ ...session, estimatedCostUsd: costOf(session, trace.events[session.id] ?? [], prices) }));

  return { ...trace, sessions };
}

function costOf(session: RunSession, events: StoredTraceEvent[], prices: PriceBook): number | null {
  if (session.kind !== "subagent" || !session.model) {
    return null;
  }

  const spend = new SubSessionSpend(prices, session.model);

  events.filter((event) => event.type === "session_progress").forEach((event) => spend.progress(session.id, modelOf(event), progressOf(event)));

  return spend.costUsd;
}

function modelOf(event: StoredTraceEvent): string | null {
  return typeof event.payload.model === "string" ? event.payload.model : null;
}

function progressOf(event: StoredTraceEvent): { totalTokens: number; toolUses: number } {
  return { totalTokens: Number(event.payload.totalTokens ?? 0), toolUses: Number(event.payload.toolUses ?? 0) };
}

function bundledPrices(): PriceBook {
  sharedPrices ??= new PriceBook();

  return sharedPrices;
}
