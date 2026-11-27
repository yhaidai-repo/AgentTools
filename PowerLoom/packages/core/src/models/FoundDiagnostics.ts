import type { FailureReportRow } from "./FailureReportRow";
import type { LogEntryRow } from "./LogEntryRow";
import type { Outcome } from "./Outcome";
import type { ReportedRunRow } from "./ReportedRunRow";
import type { SystemStatus } from "./SystemStatus";

/** What was read for a problem report's diagnostics, before it is redacted and cut. */
export interface FoundDiagnostics {
  status: Outcome<SystemStatus>;
  errors: LogEntryRow[];
  runs: ReportedRunRow[];
  failureReports: FailureReportRow[];
}
