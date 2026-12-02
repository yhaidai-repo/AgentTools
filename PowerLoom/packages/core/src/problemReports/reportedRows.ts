import { agentRun, localItem, runFailureReport, workItem, type PowerLoomDb } from "@powerloom/db";
import { and, desc, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import { runInVault } from "../agentRuns/vaultRuns";
import type { FailureReportRow } from "../models/FailureReportRow";
import type { ReportedRunRow } from "../models/ReportedRunRow";
import type { ReportedTaskRow } from "../models/ReportedTaskRow";
import { DIAGNOSTIC_LIMITS } from "./problemReportLimits";

/** The vault's runs among `runIds` and the runs of its tasks among `taskIds`: the named runs first, then the newest. */
export function loadReportedRuns(db: PowerLoomDb, vault: string, runIds: number[], taskIds: string[]): Promise<ReportedRunRow[]> {
  const named = [runIds.length > 0 ? inArray(agentRun.id, runIds) : null, taskIds.length > 0 ? inArray(agentRun.itemId, taskIds) : null].filter((condition): condition is SQL => condition !== null);

  if (named.length === 0) {
    return Promise.resolve([]);
  }

  return db
    .select({ id: agentRun.id, stage: agentRun.stage, outcome: agentRun.outcome, error: agentRun.error, startedAt: agentRun.startedAt, endedAt: agentRun.endedAt, itemId: agentRun.itemId })
    .from(agentRun)
    .leftJoin(localItem, eq(localItem.id, agentRun.itemId))
    .leftJoin(workItem, eq(workItem.adoId, agentRun.pbiId))
    .where(and(or(...named), runInVault(vault)))
    .orderBy(desc(isNamedRun(runIds)), desc(agentRun.startedAt))
    .limit(DIAGNOSTIC_LIMITS.runs);
}

/** The vault's tasks among `ids`. */
export function loadReportedTasks(db: PowerLoomDb, vault: string, ids: string[]): Promise<ReportedTaskRow[]> {
  if (ids.length === 0) {
    return Promise.resolve([]);
  }

  return db
    .select({ id: localItem.id, kind: localItem.kind, title: localItem.title, status: localItem.status })
    .from(localItem)
    .where(and(inArray(localItem.id, ids), eq(localItem.vault, vault)));
}

/** The vault's failure reports among `ids`, newest first. */
export function loadNamedFailureReports(db: PowerLoomDb, vault: string, ids: number[]): Promise<FailureReportRow[]> {
  return db.select().from(runFailureReport)
    .where(and(eq(runFailureReport.vault, vault), inArray(runFailureReport.id, ids)))
    .orderBy(desc(runFailureReport.createdAt));
}

// A task's runs fill the places the chat's own run ids leave.
function isNamedRun(runIds: number[]): SQL {
  return runIds.length > 0 ? inArray(agentRun.id, runIds) : sql`false`;
}
