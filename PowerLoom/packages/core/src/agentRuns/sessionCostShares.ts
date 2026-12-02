import { PriceBook, SubSessionSpend, type StoredTraceEvent } from "@agenttools/usage";
import type { RunSession } from "../models/RunSession";
import type { RunSessionTrace } from "../models/RunSessionTrace";
import { MAIN_SESSION_ID } from "./sessionIds";

let sharedPrices: PriceBook | null = null;

/**
 * The trace's sessions with each sub-agent's share of the run's recorded cost. The SDK books sub-agents' spend only into the run's
 * total, so the total is split by weight: each sub-agent weighs what its progress would cost at its model's prices (SubSessionSpend,
 * which errs high on its own), the main session what its own turns cost. The shares and the main session's part add up to the run's cost.
 * No share without a recorded run cost, or for a sub-agent whose model is unknown. Server side only (PriceBook reads its prices from a file).
 */
export function splitRunCostBySession(trace: RunSessionTrace, runCostUsd: number | null, prices: PriceBook = bundledPrices()): RunSessionTrace {
  const weights = new Map(trace.sessions.map((session) => [session.id, weightOf(session, trace.events[session.id] ?? [], prices)] as const));
  const total = mainWeight(trace, prices) + [...weights.values()].reduce<number>((sum, weight) => sum + (weight ?? 0), 0);
  const sessions = trace.sessions.map((session) => ({ ...session, costShare: shareOf(weights.get(session.id) ?? null, total, runCostUsd) }));

  return { ...trace, sessions };
}

function shareOf(weight: number | null, total: number, runCostUsd: number | null): RunSession["costShare"] {
  if (weight === null || runCostUsd === null || total <= 0) {
    return null;
  }

  return { usd: (runCostUsd * weight) / total, ofRunUsd: runCostUsd };
}

// A sub-agent whose own usage the trace holds (Codex books each sub-agent's tokens in its session) weighs that usage; any
// other weighs the estimate from its progress.
function weightOf(session: RunSession, events: StoredTraceEvent[], prices: PriceBook): number | null {
  const booked = events.filter((event) => event.type === "usage");

  if (session.kind !== "subagent") {
    return null;
  }

  if (booked.length > 0) {
    return costOf(booked, prices);
  }

  if (!session.model) {
    return null;
  }

  const spend = new SubSessionSpend(prices, session.model);

  events.filter((event) => event.type === "session_progress").forEach((event) => spend.progress(session.id, modelOf(event), progressOf(event)));

  return spend.costUsd;
}

// The main session's own turns: usage events without the result's correction, which holds the sub-agents' usage.
function mainWeight(trace: RunSessionTrace, prices: PriceBook): number {
  const turns = (trace.events[MAIN_SESSION_ID] ?? []).filter((event) => event.type === "usage" && event.payload.correction !== true);

  return costOf(turns, prices);
}

function costOf(usage: StoredTraceEvent[], prices: PriceBook): number {
  return usage.reduce((sum, event) => sum + prices.cost(String(event.payload.model), tokensOf(event), event.at).costUsd, 0);
}

function tokensOf(event: StoredTraceEvent): { inputTokens: number; outputTokens: number; cacheReadTokens: number; cacheWriteTokens: number } {
  const { inputTokens, outputTokens, cacheReadTokens, cacheWriteTokens } = event.payload;

  return { inputTokens: Number(inputTokens ?? 0), outputTokens: Number(outputTokens ?? 0), cacheReadTokens: Number(cacheReadTokens ?? 0), cacheWriteTokens: Number(cacheWriteTokens ?? 0) };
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
