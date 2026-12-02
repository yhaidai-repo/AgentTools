import { ALL_FAILURE_AGENTS, loadRecentFailureReports } from "../failureReports/failureReportSummary";
import { readLogEntries } from "../logs/logEntries";
import type { ActionContext } from "../models/ActionContext";
import type { FailureReportRow } from "../models/FailureReportRow";
import type { ProblemDiagnostics } from "../models/ProblemDiagnostics";
import type { ReportProblemInput } from "../models/ReportProblemInput";
import type { ReportWindow } from "../models/ReportWindow";
import type { TextCleaner } from "../models/TextCleaner";
import { DIAGNOSTIC_LIMITS } from "./problemReportLimits";
import { readRunEvidence, readTaskEvidence } from "./readEvidence";
import { loadNamedFailureReports, loadReportedRuns, loadReportedTasks } from "./reportedRows";
import { reportWindow } from "./reportWindow";
import { shapeDiagnostics } from "./shapeDiagnostics";

const DAY_MS = 24 * 60 * 60 * 1000;

/** What PowerLoom itself knows about the problem, read here so a report's diagnostics aren't the chat's claims. */
export async function collectDiagnostics(context: ActionContext, input: ReportProblemInput, clean: TextCleaner): Promise<ProblemDiagnostics> {
  const now = new Date();

  const [runs, tasks] = await Promise.all([
    loadReportedRuns(context.db, input.vault, input.runIds, input.taskIds),
    loadReportedTasks(context.db, input.vault, input.taskIds),
  ]);

  const window = reportWindow(runs, now);

  const [status, errors, foundRuns, foundTasks, failureReports] = await Promise.all([
    context.powerloom.status(),
    errorsIn(context, input.vault, window),
    Promise.all(runs.map((run) => readRunEvidence(context, input.vault, run))),
    Promise.all(tasks.map((task) => readTaskEvidence(context, task, now))),
    failureReportsOf(context, input, new Date(now.getTime() - DAY_MS)),
  ]);

  return shapeDiagnostics({ status, errors, window, runs: foundRuns, tasks: foundTasks, failureReports }, input, clean, now);
}

function errorsIn(context: ActionContext, vault: string, window: ReportWindow) {
  return readLogEntries(context.db, { since: window.from, until: window.to, level: "error", vault, limit: DIAGNOSTIC_LIMITS.errorRowsRead });
}

// The reports the chat names, else the vault's latest.
function failureReportsOf(context: ActionContext, input: ReportProblemInput, since: Date): Promise<FailureReportRow[]> {
  if (input.failureReportIds.length > 0) {
    return loadNamedFailureReports(context.db, input.vault, input.failureReportIds);
  }

  return loadRecentFailureReports(context.db, input.vault, since, ALL_FAILURE_AGENTS, DIAGNOSTIC_LIMITS.failureReports);
}
