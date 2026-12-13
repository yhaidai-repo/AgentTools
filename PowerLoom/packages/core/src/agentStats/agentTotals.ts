import type { UsageRecord, UsageStore } from "@agenttools/usage";
import type { PowerLoomDb } from "@powerloom/db";
import { vaultRunSpans } from "../agentRuns/vaultRuns";
import type { AgentTotals } from "../models/AgentTotals";
import type { RunSpan } from "../models/RunSpan";
import type { VaultRunSpan } from "../models/VaultRunSpan";
import { runWallMs, sumWallMs } from "./runWallTime";

const NO_USAGE: AgentTotals = { runs: 0, tokens: 0, costUsd: 0, durationMs: 0, workingMs: 0 };

// Per agent, the usage of the vault's runs in the period (user decision 2026-10-06: the Agents page shows the selected
// vault): usage records are keyed by run, so the vault's run ids pick them. The time is the runs' own clock, so a run
// still going adds time and no cost.
export async function loadAgentTotals(db: PowerLoomDb, usage: UsageStore, from: Date, vault: string, now = new Date()): Promise<Map<string, AgentTotals>> {
  const spans = await vaultRunSpans(db, from, vault);
  const records = spans.length === 0 ? [] : await usage.records({ from, runIds: spans.map((span) => String(span.id)) });
  const totals = new Map<string, AgentTotals>();

  for (const record of records) {
    const agent = String(record.labels.agent ?? "");

    totals.set(agent, add(totals.get(agent), record));
  }

  for (const span of spans) {
    totals.set(span.stage, withWallTime(totals.get(span.stage), span, now));
  }

  return totals;
}

// What a PBI's runs spent in all (user request 2026-10-13: total agent time and cost on the PBI page). Usage records
// start with their run, so the PBI's earliest run bounds the read.
export async function loadRunTotals(usage: UsageStore, runs: (RunSpan & { id: number })[], now = new Date()): Promise<AgentTotals> {
  if (runs.length === 0) {
    return NO_USAGE;
  }

  const runIds = new Set(runs.map((run) => String(run.id)));
  const from = new Date(Math.min(...runs.map((run) => run.startedAt.getTime())));
  const records = await usage.records({ from, runIds: [...runIds] });

  return { ...records.reduce(add, NO_USAGE), durationMs: sumWallMs(runs, now) };
}

function add(totals: AgentTotals | undefined, record: UsageRecord): AgentTotals {
  const tokens = record.inputTokens + record.outputTokens + record.cacheReadTokens + record.cacheWriteTokens;
  const current = totals ?? NO_USAGE;

  return {
    runs: current.runs + 1,
    tokens: current.tokens + tokens,
    costUsd: current.costUsd + record.costUsd,
    accountingComplete: current.accountingComplete !== false && record.accountingComplete !== false,
    durationMs: current.durationMs,
    workingMs: current.workingMs + record.durationMs,
  };
}

function withWallTime(totals: AgentTotals | undefined, span: VaultRunSpan, now: Date): AgentTotals {
  const current = totals ?? NO_USAGE;

  return { ...current, durationMs: current.durationMs + runWallMs(span, now) };
}
