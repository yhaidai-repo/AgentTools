import { runRef } from "../agentRuns/vaultRuns";
import { failureReportView } from "../failureReports/failureReportView";
import { logEntryView } from "../logs/logEntryView";
import type { DiagnosticRun } from "../models/DiagnosticRun";
import type { DiagnosticStatus } from "../models/DiagnosticStatus";
import type { FailureReportRow } from "../models/FailureReportRow";
import type { FailureReportView } from "../models/FailureReportView";
import type { FoundDiagnostics } from "../models/FoundDiagnostics";
import type { LogEntryRow } from "../models/LogEntryRow";
import type { LogEntryView } from "../models/LogEntryView";
import type { Outcome } from "../models/Outcome";
import type { ProblemDiagnostics } from "../models/ProblemDiagnostics";
import type { ReportProblemInput } from "../models/ReportProblemInput";
import type { ReportedRunRow } from "../models/ReportedRunRow";
import type { SystemStatus } from "../models/SystemStatus";
import type { TextCleaner } from "../models/TextCleaner";
import { fittedDiagnostics } from "./fittedDiagnostics";
import { DIAGNOSTIC_LIMITS, REPORT_LIMITS } from "./problemReportLimits";

/** What was found, as the report carries it: every text redacted and cut, the whole within the report's limit. */
export function shapeDiagnostics(found: FoundDiagnostics, named: Pick<ReportProblemInput, "runIds" | "failureReportIds" | "taskIds">, clean: TextCleaner, collectedAt: Date): ProblemDiagnostics {
  const diagnostics: ProblemDiagnostics = {
    collectedAt: collectedAt.toISOString(),
    status: statusSummary(found.status, clean),
    errors: found.errors.slice(0, DIAGNOSTIC_LIMITS.errors).map((row) => errorEntry(row, clean)),
    runs: found.runs.slice(0, DIAGNOSTIC_LIMITS.runs).map((row) => runEntry(row, clean)),
    failureReports: found.failureReports.slice(0, DIAGNOSTIC_LIMITS.failureReports).map((row) => failureEntry(row, clean)),
    taskIds: named.taskIds.map((id) => clean(id, DIAGNOSTIC_LIMITS.taskIdChars)),
    notFound: [...missing(named.runIds, found.runs).map(runRef), ...missing(named.failureReportIds, found.failureReports).map((id) => `FR-${id}`)],
  };

  return fittedDiagnostics(diagnostics, REPORT_LIMITS.diagnosticsBytes);
}

function statusSummary(status: Outcome<SystemStatus>, clean: TextCleaner): DiagnosticStatus {
  if (!status.ok) {
    return { unavailable: clean(status.error, DIAGNOSTIC_LIMITS.detailChars) };
  }

  const { database, runner, attention } = status.value;
  const detail = (text: string) => clean(text, DIAGNOSTIC_LIMITS.detailChars);

  return {
    database: { state: database.state, detail: detail(database.detail) },
    runner: { state: runner.state, reachable: runner.reachable, runningTask: optional(runner.runningTask, detail), detail: optional(runner.detail, detail) },
    attention: attention.slice(0, DIAGNOSTIC_LIMITS.attention).map((item) => ({ component: detail(item.component), severity: item.severity, message: detail(item.message) })),
  };
}

function errorEntry(row: LogEntryRow, clean: TextCleaner): LogEntryView {
  return { ...logEntryView(row), message: clean(row.message, DIAGNOSTIC_LIMITS.errorChars) };
}

function runEntry(row: ReportedRunRow, clean: TextCleaner): DiagnosticRun {
  return {
    id: runRef(row.id),
    stage: row.stage,
    outcome: row.outcome,
    error: optional(row.error, (error) => clean(error, DIAGNOSTIC_LIMITS.runErrorChars)),
    startedAt: row.startedAt,
    endedAt: row.endedAt,
  };
}

// Every field a reporter wrote is free text.
function failureEntry(row: FailureReportRow, clean: TextCleaner): FailureReportView {
  const view = failureReportView(row);
  const detail = (text: string) => clean(text, DIAGNOSTIC_LIMITS.detailChars);

  return { ...view, tool: optional(view.tool, detail), target: detail(view.target), saw: detail(view.saw), instead: optional(view.instead, detail) };
}

function optional(text: string | null, clean: (text: string) => string): string | null {
  return text === null ? null : clean(text);
}

function missing(ids: number[], rows: { id: number }[]): number[] {
  const found = new Set(rows.map((row) => row.id));

  return ids.filter((id) => !found.has(id));
}
