import type { DiagnosticRun } from "./DiagnosticRun";
import type { DiagnosticStatus } from "./DiagnosticStatus";
import type { FailureReportView } from "./FailureReportView";
import type { LogEntryView } from "./LogEntryView";

/** What PowerLoom itself adds to a problem report, with secrets and the PC's folder paths hidden. */
export interface ProblemDiagnostics {
  collectedAt: string;
  status: DiagnosticStatus;
  errors: LogEntryView[];
  runs: DiagnosticRun[];
  failureReports: FailureReportView[];
  taskIds: string[];
  /** The runs and failure reports the chat named that the vault doesn't have. */
  notFound: string[];
  /** Entries left out to keep the diagnostics within the report's limit. */
  omittedForSize?: number;
}
