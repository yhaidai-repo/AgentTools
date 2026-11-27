import { ALL_FAILURE_AGENTS, loadRecentFailureReports } from "../failureReports/failureReportSummary";
import { readLogEntries } from "../logs/logEntries";
import type { ActionContext } from "../models/ActionContext";
import type { FailureReportRow } from "../models/FailureReportRow";
import type { ProblemDiagnostics } from "../models/ProblemDiagnostics";
import type { ReportProblemInput } from "../models/ReportProblemInput";
import type { TextCleaner } from "../models/TextCleaner";
import { DIAGNOSTIC_LIMITS } from "./problemReportLimits";
import { loadNamedFailureReports, loadReportedRuns } from "./reportedRows";
import { shapeDiagnostics } from "./shapeDiagnostics";

const DAY_MS = 24 * 60 * 60 * 1000;

/** What PowerLoom itself knows about the problem, read here so a report's diagnostics aren't the chat's claims. */
export async function collectDiagnostics(context: ActionContext, input: ReportProblemInput, clean: TextCleaner): Promise<ProblemDiagnostics> {
  const now = new Date();
  const since = new Date(now.getTime() - DAY_MS);
  const [status, errors, runs, failureReports] = await Promise.all([
    context.powerloom.status(),
    readLogEntries(context.db, { since, level: "error", vault: input.vault, limit: DIAGNOSTIC_LIMITS.errors }),
    loadReportedRuns(context.db, input.vault, input.runIds),
    failureReportsOf(context, input, since),
  ]);

  return shapeDiagnostics({ status, errors, runs, failureReports }, input, clean, now);
}

// The reports the chat names, else the vault's latest.
function failureReportsOf(context: ActionContext, input: ReportProblemInput, since: Date): Promise<FailureReportRow[]> {
  if (input.failureReportIds.length > 0) {
    return loadNamedFailureReports(context.db, input.vault, input.failureReportIds);
  }

  return loadRecentFailureReports(context.db, input.vault, since, ALL_FAILURE_AGENTS, DIAGNOSTIC_LIMITS.failureReports);
}
