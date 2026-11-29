import type { UsageStore } from "@agenttools/usage";
import { agentRun, runResult, type PowerLoomDb } from "@powerloom/db";
import { asc, eq, inArray } from "drizzle-orm";
import { modelLabelOf } from "../modelLabel";
import type { RunAgentSessionView } from "../models/RunAgentSessionView";
import { sessionMessageOf, summaryOf } from "./sessionMessage";

// The agent sessions a run made (start_agent and send_to_agent), or several runs at once, oldest first: each message is a run of its own whose parent is
// the run that asked. One query reads them all and one usage read their costs, however many runs asked.
export async function loadRunAgentSessions(db: PowerLoomDb, usage: UsageStore, callerRunIds: number | readonly number[]): Promise<RunAgentSessionView[]> {
  const parentRunIds = distinctRunIds(callerRunIds);

  if (parentRunIds.length === 0) {
    return [];
  }

  const rows = await db
    .select({ id: agentRun.id, stage: agentRun.stage, model: agentRun.model, startedAt: agentRun.startedAt, endedAt: agentRun.endedAt, parentRunId: agentRun.parentRunId, continuesRunId: agentRun.continuesRunId, outcome: agentRun.outcome, error: agentRun.error, input: agentRun.input, status: runResult.status, body: runResult.body })
    .from(agentRun)
    .leftJoin(runResult, eq(runResult.runId, agentRun.id))
    .where(inArray(agentRun.parentRunId, parentRunIds))
    .orderBy(asc(agentRun.id));

  if (rows.length === 0) {
    return [];
  }

  const costs = await costsOf(usage, rows.map((row) => row.id));
  const roots = threadRootsOf(rows);

  return rows.map((row) => ({
    runId: row.id,
    parentRunId: row.parentRunId!,
    worker: row.stage,
    model: row.model,
    modelLabel: row.model ? modelLabelOf(row.model) : null,
    startedAt: row.startedAt,
    endedAt: row.endedAt,
    isFollowUp: row.continuesRunId !== null,
    continuesRunId: row.continuesRunId,
    threadRootRunId: roots.get(row.id) ?? row.id,
    message: sessionMessageOf(row.input ?? ""),
    answer: row.body === null ? null : summaryOf(row.body),
    fullAnswer: row.body,
    status: row.status,
    outcome: row.outcome,
    error: row.error,
    costUsd: costs.get(row.id) ?? null,
  }));
}

function distinctRunIds(runIds: number | readonly number[]): number[] {
  return [...new Set(typeof runIds === "number" ? [runIds] : runIds)];
}

async function costsOf(usage: UsageStore, runIds: number[]): Promise<Map<number, number>> {
  const records = await usage.records({ from: new Date(0), runIds: runIds.map(String) });

  return new Map(records.map((record) => [Number(record.runId), record.costUsd]));
}

// Each session's thread root, threaded among the sessions of its own asking run only: a link to another run's session counts as missing, so a
// conversation never reaches outside the runs asked for.
function threadRootsOf(rows: readonly { id: number; parentRunId: number | null; continuesRunId: number | null }[]): Map<number, number> {
  const callers = new Set(rows.map((row) => row.parentRunId));

  return new Map([...callers].flatMap((caller) => callerThreadRoots(rows.filter((row) => row.parentRunId === caller))));
}

// One asking run's sessions, each with the first message of its thread. A chain whose start isn't loaded (deleted, or another run's) starts at its
// earliest loaded message, so no message is dropped and unrelated chains stay apart.
function callerThreadRoots(rows: readonly { id: number; continuesRunId: number | null }[]): [number, number][] {
  const links = new Map(rows.map((row) => [row.id, row.continuesRunId]));
  const ends = rows.map((row) => [row.id, chainEndOf(row.id, links)] as const);
  const earliest = earliestRunPerEnd(ends);

  return ends.map(([runId, end]) => [runId, links.has(end) ? end : earliest.get(end) ?? runId]);
}

// Where a session's continues links end among its asking run's sessions: the conversation's first message, the missing message an orphan chain
// continued, or the smallest run of a malformed loop. The visited set bounds the walk by the number of sessions.
function chainEndOf(runId: number, links: ReadonlyMap<number, number | null>): number {
  const visited = new Set([runId]);
  let last = runId;
  let next = links.get(runId) ?? null;

  while (next !== null && links.has(next) && !visited.has(next)) {
    visited.add(next);
    last = next;
    next = links.get(next) ?? null;
  }

  if (next === null) {
    return last;
  }

  return visited.has(next) ? smallestInLoop([...visited], next) : next;
}

function smallestInLoop(path: readonly number[], entry: number): number {
  return Math.min(...path.slice(path.indexOf(entry)));
}

function earliestRunPerEnd(ends: readonly (readonly [number, number])[]): Map<number, number> {
  const earliest = new Map<number, number>();

  for (const [runId, end] of ends) {
    earliest.set(end, Math.min(runId, earliest.get(end) ?? runId));
  }

  return earliest;
}
