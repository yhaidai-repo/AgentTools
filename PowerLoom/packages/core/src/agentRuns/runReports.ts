import { runFailureReport, vaultCapture, type PowerLoomDb } from "@powerloom/db";
import { asc, eq } from "drizzle-orm";
import type { RunCaptureView } from "../models/RunCaptureView";
import type { RunFailureReportView } from "../models/RunFailureReportView";

// VaultCapture results of a run: created or appended drafts, or the module's reasons for rejecting.
export function loadRunCaptures(db: PowerLoomDb, runId: number): Promise<RunCaptureView[]> {
  return db
    .select({ id: vaultCapture.id, name: vaultCapture.name, status: vaultCapture.status, filePath: vaultCapture.filePath, errors: vaultCapture.errors })
    .from(vaultCapture)
    .where(eq(vaultCapture.runId, runId));
}

// What the agent says went wrong in this run and what it did about it (report_failure), oldest first.
export function loadRunFailureReports(db: PowerLoomDb, runId: number): Promise<RunFailureReportView[]> {
  return db
    .select({ id: runFailureReport.id, tool: runFailureReport.tool, target: runFailureReport.target, saw: runFailureReport.saw, kind: runFailureReport.kind, workaround: runFailureReport.workaround, instead: runFailureReport.instead, impact: runFailureReport.impact })
    .from(runFailureReport)
    .where(eq(runFailureReport.runId, runId))
    .orderBy(asc(runFailureReport.id));
}
