import type { DiagnosticRun } from "./DiagnosticRun";
import type { DiagnosticStatus } from "./DiagnosticStatus";
import type { DiagnosticTask } from "./DiagnosticTask";
import type { FailureReportView } from "./FailureReportView";
import type { LogEntryView } from "./LogEntryView";

/** What PowerLoom itself adds to a problem report, with secrets and the PC's folder paths hidden. */
export interface ProblemDiagnostics {
  collectedAt: string;
  status: DiagnosticStatus;
  /** The reported runs (named, or of the named tasks) with their traces, tool calls and logs. */
  runs: DiagnosticRun[];
  tasks: DiagnosticTask[];
  /** Other errors logged while the reported runs ran (the last day when none is), repeats as one entry with a count. */
  errors: LogEntryView[];
  errorWindow: { from: string; to: string };
  failureReports: FailureReportView[];
  /** The runs, tasks and failure reports the chat named that the vault doesn't have. */
  notFound: string[];
  /** Entries left out to keep the diagnostics within the report's limit. */
  omittedForSize?: number;
}
