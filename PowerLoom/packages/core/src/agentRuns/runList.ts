import type { UsageRecord, UsageStore } from "@agenttools/usage";
import { agentRun, localItem, workItem, type PowerLoomDb } from "@powerloom/db";
import { and, desc, eq, gte, notInArray, type SQL } from "drizzle-orm";
import { flowScopeConditions } from "../flowScopeConditions";
import { inFinishedExecution } from "../inFinishedExecution";
import type { RunListFilter } from "../models/RunListFilter";
import type { RunListRow } from "../models/RunListRow";
import { JOB_STAGES } from "../runs";
import { runInVault } from "./vaultRuns";

export const MAX_RUNS = 200;

// Agent runs (job runs, e.g. sync and pull request checks, are the worker's, not an agent's) with the task each one
// worked on, newest first.
export async function loadRunList(db: PowerLoomDb, usage: UsageStore, filter: RunListFilter, from: Date, vault: string): Promise<RunListRow[]> {
  const runs = await db
    .select({ run: agentRun, task: localItem, inFinished: inFinishedExecution() })
    .from(agentRun)
    .leftJoin(localItem, eq(localItem.id, agentRun.itemId))
    .leftJoin(workItem, eq(workItem.adoId, agentRun.pbiId))
    .where(and(runInVault(vault), ...runConditions(filter, from)))
    .orderBy(desc(agentRun.id))
    .limit(MAX_RUNS);
  const usageRecords = await usageByRun(usage, from, runs.map(({ run }) => String(run.id)));

  return runs.map(({ run, task, inFinished }) => ({ run, task: task && { ...task, inFinishedExecution: inFinished }, usage: usageRecords.get(String(run.id)) ?? null }));
}

export function runConditions(filter: RunListFilter, from: Date): SQL[] {
  const conditions: SQL[] = [notInArray(agentRun.stage, JOB_STAGES), gte(agentRun.startedAt, from)];

  if (filter.agent) {
    conditions.push(eq(agentRun.stage, filter.agent));
  }

  if (filter.outcome) {
    conditions.push(eq(agentRun.outcome, filter.outcome as (typeof agentRun.$inferSelect)["outcome"]));
  }

  return [...conditions, ...flowScopeConditions(filter)];
}

async function usageByRun(usage: UsageStore, from: Date, runIds: string[]): Promise<Map<string, UsageRecord>> {
  const records = runIds.length === 0 ? [] : await usage.records({ from, runIds });

  return new Map(records.map((record) => [record.runId, record]));
}
