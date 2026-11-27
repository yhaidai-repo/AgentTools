import { agentRun, localItem, runFailureReport, workItem, type PowerLoomDb } from "@powerloom/db";
import { and, desc, eq, inArray } from "drizzle-orm";
import { runInVault } from "../agentRuns/vaultRuns";
import type { FailureReportRow } from "../models/FailureReportRow";
import type { ReportedRunRow } from "../models/ReportedRunRow";

/** The vault's runs among `ids`, newest first. */
export function loadReportedRuns(db: PowerLoomDb, vault: string, ids: number[]): Promise<ReportedRunRow[]> {
  if (ids.length === 0) {
    return Promise.resolve([]);
  }

  return db
    .select({ id: agentRun.id, stage: agentRun.stage, outcome: agentRun.outcome, error: agentRun.error, startedAt: agentRun.startedAt, endedAt: agentRun.endedAt })
    .from(agentRun)
    .leftJoin(localItem, eq(localItem.id, agentRun.itemId))
    .leftJoin(workItem, eq(workItem.adoId, agentRun.pbiId))
    .where(and(inArray(agentRun.id, ids), runInVault(vault)))
    .orderBy(desc(agentRun.startedAt));
}

/** The vault's failure reports among `ids`, newest first. */
export function loadNamedFailureReports(db: PowerLoomDb, vault: string, ids: number[]): Promise<FailureReportRow[]> {
  return db.select().from(runFailureReport)
    .where(and(eq(runFailureReport.vault, vault), inArray(runFailureReport.id, ids)))
    .orderBy(desc(runFailureReport.createdAt));
}
