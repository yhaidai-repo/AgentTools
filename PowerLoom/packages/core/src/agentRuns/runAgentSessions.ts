import type { UsageStore } from "@agenttools/usage";
import { agentRun, runResult, type PowerLoomDb } from "@powerloom/db";
import { asc, eq } from "drizzle-orm";
import type { RunAgentSessionView } from "../models/RunAgentSessionView";
import { sessionMessageOf, summaryOf } from "./sessionMessage";

// The agent sessions a run made (start_agent and send_to_agent), oldest first: each message is a run of its own whose parent is this run.
export async function loadRunAgentSessions(db: PowerLoomDb, usage: UsageStore, runId: number): Promise<RunAgentSessionView[]> {
  const rows = await db
    .select({ id: agentRun.id, stage: agentRun.stage, continuesRunId: agentRun.continuesRunId, outcome: agentRun.outcome, error: agentRun.error, input: agentRun.input, status: runResult.status, body: runResult.body })
    .from(agentRun)
    .leftJoin(runResult, eq(runResult.runId, agentRun.id))
    .where(eq(agentRun.parentRunId, runId))
    .orderBy(asc(agentRun.id));

  if (rows.length === 0) {
    return [];
  }

  const costs = await costsOf(usage, rows.map((row) => row.id));

  return rows.map((row) => ({
    runId: row.id,
    worker: row.stage,
    isFollowUp: row.continuesRunId !== null,
    message: sessionMessageOf(row.input ?? ""),
    answer: row.body === null ? null : summaryOf(row.body),
    status: row.status,
    outcome: row.outcome,
    error: row.error,
    costUsd: costs.get(row.id) ?? null,
  }));
}

async function costsOf(usage: UsageStore, runIds: number[]): Promise<Map<number, number>> {
  const records = await usage.records({ from: new Date(0), runIds: runIds.map(String) });

  return new Map(records.map((record) => [Number(record.runId), record.costUsd]));
}
