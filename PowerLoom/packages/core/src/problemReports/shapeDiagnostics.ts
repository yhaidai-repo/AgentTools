import { runRef } from "../agentRuns/vaultRuns";
import { failureReportView } from "../failureReports/failureReportView";
import type { DiagnosticStatus } from "../models/DiagnosticStatus";
import type { DiagnosticTask } from "../models/DiagnosticTask";
import type { FailureReportRow } from "../models/FailureReportRow";
import type { FailureReportView } from "../models/FailureReportView";
import type { FoundDiagnostics } from "../models/FoundDiagnostics";
import type { FoundTask } from "../models/FoundTask";
import type { Outcome } from "../models/Outcome";
import type { ProblemDiagnostics } from "../models/ProblemDiagnostics";
import type { ReportedSubjects } from "../models/ReportedSubjects";
import type { ReportProblemInput } from "../models/ReportProblemInput";
import type { SystemStatus } from "../models/SystemStatus";
import type { TextCleaner } from "../models/TextCleaner";
import { otherErrors } from "./collapsedErrors";
import { diagnosticLog, optional } from "./diagnosticText";
import { fittedDiagnostics } from "./fittedDiagnostics";
import { DIAGNOSTIC_LIMITS, REPORT_LIMITS } from "./problemReportLimits";
import { runEntry } from "./runEntry";

type NamedSubjects = Pick<ReportProblemInput, "runIds" | "failureReportIds" | "taskIds">;

/** What was found, as the report carries it: every text redacted and cut, the whole within the report's limit. */
export function shapeDiagnostics(found: FoundDiagnostics, named: NamedSubjects, clean: TextCleaner, collectedAt: Date): ProblemDiagnostics {
  const runs = found.runs.slice(0, DIAGNOSTIC_LIMITS.runs);
  const runBytes = Math.min(DIAGNOSTIC_LIMITS.runBytes, Math.floor(DIAGNOSTIC_LIMITS.runsBytes / Math.max(1, runs.length)));

  const diagnostics: ProblemDiagnostics = {
    collectedAt: collectedAt.toISOString(),
    status: statusSummary(found.status, clean),
    runs: runs.map((run) => runEntry(run, runBytes, clean)),
    tasks: found.tasks.slice(0, DIAGNOSTIC_LIMITS.tasks).map((task) => taskEntry(task, clean)),
    errors: otherErrors(found.errors, reportedSubjects(found), DIAGNOSTIC_LIMITS.errors).map((row) => diagnosticLog(row, clean, DIAGNOSTIC_LIMITS.errorChars)),
    errorWindow: { from: found.window.from.toISOString(), to: found.window.to.toISOString() },
    failureReports: found.failureReports.slice(0, DIAGNOSTIC_LIMITS.failureReports).map((row) => failureEntry(row, clean)),
    notFound: notFound(found, named, clean),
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

function taskEntry({ task, logs }: FoundTask, clean: TextCleaner): DiagnosticTask {
  return {
    id: task.id,
    kind: task.kind,
    title: clean(task.title, DIAGNOSTIC_LIMITS.taskTitleChars),
    status: task.status,
    logs: logs.map((row) => diagnosticLog(row, clean, DIAGNOSTIC_LIMITS.logChars)),
  };
}

// Every field a reporter wrote is free text.
function failureEntry(row: FailureReportRow, clean: TextCleaner): FailureReportView {
  const view = failureReportView(row);
  const detail = (text: string) => clean(text, DIAGNOSTIC_LIMITS.detailChars);

  return { ...view, tool: optional(view.tool, detail), target: detail(view.target), saw: detail(view.saw), instead: optional(view.instead, detail) };
}

function reportedSubjects(found: FoundDiagnostics): ReportedSubjects {
  const runTasks = found.runs.map(({ run }) => run.itemId).filter((id): id is string => id !== null);

  return { runIds: new Set(found.runs.map(({ run }) => run.id)), taskIds: new Set([...runTasks, ...found.tasks.map(({ task }) => task.id)]) };
}

function notFound(found: FoundDiagnostics, named: NamedSubjects, clean: TextCleaner): string[] {
  const runs = missing(named.runIds, found.runs.map(({ run }) => run.id)).map(runRef);
  const tasks = missing(named.taskIds, found.tasks.map(({ task }) => task.id)).map((id) => clean(id, DIAGNOSTIC_LIMITS.taskIdChars));
  const failureReports = missing(named.failureReportIds, found.failureReports.map((row) => row.id)).map((id) => `FR-${id}`);

  return [...runs, ...tasks, ...failureReports];
}

function missing<T>(ids: T[], found: T[]): T[] {
  const present = new Set(found);

  return ids.filter((id) => !present.has(id));
}
