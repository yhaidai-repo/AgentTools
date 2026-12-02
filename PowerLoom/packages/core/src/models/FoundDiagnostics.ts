import type { FailureReportRow } from "./FailureReportRow";
import type { FoundRun } from "./FoundRun";
import type { FoundTask } from "./FoundTask";
import type { LogEntryRow } from "./LogEntryRow";
import type { Outcome } from "./Outcome";
import type { ReportWindow } from "./ReportWindow";
import type { SystemStatus } from "./SystemStatus";

/** What was read for a problem report's diagnostics, before it is redacted and cut. */
export interface FoundDiagnostics {
  status: Outcome<SystemStatus>;
  /** The errors logged in `window`, newest first. */
  errors: LogEntryRow[];
  window: ReportWindow;
  runs: FoundRun[];
  tasks: FoundTask[];
  failureReports: FailureReportRow[];
}
