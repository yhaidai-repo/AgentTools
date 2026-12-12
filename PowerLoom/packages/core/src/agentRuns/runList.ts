import type { UsageRecord, UsageStore } from "@agenttools/usage";
import { agentRun, localItem, workItem, type PowerLoomDb } from "@powerloom/db";
import { and, desc, eq, gte, inArray, notInArray, sql, type SQL } from "drizzle-orm";
import { flowScopeConditions } from "../flowScopeConditions";
import { inFinishedExecution } from "../inFinishedExecution";
import type { RunListFilter } from "../models/RunListFilter";
import type { RunsListPage } from "../models/RunsListPage";
import type { RunsListRequest } from "../models/RunsListRequest";
import type { RunsListRow } from "../models/RunsListRow";
import type { RunsListTask } from "../models/RunsListTask";
import { pagingOf } from "../paging";
import { JOB_STAGES } from "../runs";
import { groupCountsOf, outcomesOfGroup } from "./runOutcomeCounts";
import { RUN_PAGE_SIZES } from "./runPageSizes";
import { runInVault } from "./vaultRuns";

type RunOutcomeValue = (typeof agentRun.$inferSelect)["outcome"];

// A forFlow marker is all the Re-run rule reads of a task's data, so the data itself is not loaded.
const FOR_FLOW = sql<string | null>`case when jsonb_typeof(${localItem.data}->'forFlow') = 'string' then ${localItem.data}->>'forFlow' end`;

// One page of the agent runs (job runs, e.g. sync and pull request checks, are the worker's, not an agent's) with the
// task each one worked on, newest first. The pills' counts and the page come from the database: a group by outcome and
// a limit with an offset.
export async function loadRunList(db: PowerLoomDb, usage: UsageStore, filter: RunListFilter, from: Date, vault: string, request: RunsListRequest): Promise<RunsListPage> {
  const byOutcome = await loadRunOutcomeCounts(db, filter, from, vault);
  const counts = groupCountsOf(byOutcome);
  const total = request.outcome === "" ? counts.all : counts[request.outcome as keyof typeof counts] ?? 0;
  const { page, size, pages } = pagingOf(total, request, RUN_PAGE_SIZES);
  const window = { outcomes: outcomesOfGroup(byOutcome, request.outcome), limit: size, offset: (page - 1) * size };
  const rows = total === 0 ? [] : await loadRunRows(db, usage, filter, from, vault, window);

  return { rows, counts, total, page, size, pages };
}

// How many runs the filters match per outcome, one row per outcome there is.
export async function loadRunOutcomeCounts(db: PowerLoomDb, filter: RunListFilter, from: Date, vault: string): Promise<Map<string, number>> {
  const rows = await db
    .select({ outcome: agentRun.outcome, runs: sql<number>`count(*)::int` })
    .from(agentRun)
    .leftJoin(localItem, eq(localItem.id, agentRun.itemId))
    .leftJoin(workItem, eq(workItem.adoId, agentRun.pbiId))
    .where(and(runInVault(vault), ...runConditions({ ...filter, outcome: "" }, from)))
    .groupBy(agentRun.outcome);

  return new Map(rows.map((row) => [row.outcome, row.runs]));
}

// The newest runs of the filters, only in these outcomes (null = every outcome), with only the columns the list shows.
export async function loadRunRows(db: PowerLoomDb, usage: UsageStore, filter: RunListFilter, from: Date, vault: string, window: { outcomes: string[] | null; limit: number; offset: number }): Promise<RunsListRow[]> {
  const runs = await listedRuns(db)
    .where(and(runInVault(vault), ...runConditions(filter, from), ...outcomeCondition(window.outcomes)))
    .orderBy(desc(agentRun.id))
    .limit(window.limit)
    .offset(window.offset);
  const usageRecords = await usageByRun(usage, from, runs.map((row) => String(row.id)));

  return runs.map((row) => ({ run: runOf(row), task: taskOf(row), usage: usageRecords.get(String(row.id)) ?? null }));
}

export function runConditions(filter: RunListFilter, from: Date): SQL[] {
  const conditions: SQL[] = [notInArray(agentRun.stage, JOB_STAGES), gte(agentRun.startedAt, from)];

  if (filter.agent) {
    conditions.push(eq(agentRun.stage, filter.agent));
  }

  if (filter.outcome) {
    conditions.push(eq(agentRun.outcome, filter.outcome as RunOutcomeValue));
  }

  return [...conditions, ...flowScopeConditions(filter)];
}

function listedRuns(db: PowerLoomDb) {
  return db
    .select({
      id: agentRun.id,
      stage: agentRun.stage,
      pbiId: agentRun.pbiId,
      itemId: agentRun.itemId,
      model: agentRun.model,
      promptVersion: agentRun.promptVersion,
      startedAt: agentRun.startedAt,
      endedAt: agentRun.endedAt,
      outcome: agentRun.outcome,
      error: agentRun.error,
      continuesRunId: agentRun.continuesRunId,
      taskId: localItem.id,
      taskTitle: localItem.title,
      taskPbiId: localItem.pbiId,
      taskStatus: localItem.status,
      taskAssignee: localItem.assignee,
      taskKind: localItem.kind,
      taskAttempts: localItem.attempts,
      taskHeldBy: localItem.heldBy,
      taskFlowExecutionId: localItem.flowExecutionId,
      taskForFlow: FOR_FLOW,
      inFinished: inFinishedExecution(),
    })
    .from(agentRun)
    .leftJoin(localItem, eq(localItem.id, agentRun.itemId))
    .leftJoin(workItem, eq(workItem.adoId, agentRun.pbiId));
}

type ListedRow = Awaited<ReturnType<ReturnType<typeof listedRuns>["limit"]>>[number];

function outcomeCondition(outcomes: string[] | null): SQL[] {
  if (!outcomes) {
    return [];
  }

  return [outcomes.length === 0 ? sql`false` : inArray(agentRun.outcome, outcomes as RunOutcomeValue[])];
}

function runOf(row: ListedRow): RunsListRow["run"] {
  const { id, stage, pbiId, itemId, model, promptVersion, startedAt, endedAt, outcome, error, continuesRunId } = row;

  return { id, stage, pbiId, itemId, model, promptVersion, startedAt, endedAt, outcome, error, continuesRunId };
}

function taskOf(row: ListedRow): RunsListTask | null {
  if (row.taskId === null) {
    return null;
  }

  return {
    id: row.taskId,
    title: row.taskTitle!,
    pbiId: row.taskPbiId,
    status: row.taskStatus!,
    assignee: row.taskAssignee!,
    kind: row.taskKind!,
    attempts: row.taskAttempts!,
    heldBy: row.taskHeldBy!,
    flowExecutionId: row.taskFlowExecutionId,
    data: row.taskForFlow === null ? null : { forFlow: row.taskForFlow },
    inFinishedExecution: row.inFinished,
  };
}

async function usageByRun(usage: UsageStore, from: Date, runIds: string[]): Promise<Map<string, UsageRecord>> {
  const records = runIds.length === 0 ? [] : await usage.records({ from, runIds });

  return new Map(records.map((record) => [record.runId, record]));
}
