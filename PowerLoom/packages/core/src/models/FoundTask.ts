import type { LogEntryRow } from "./LogEntryRow";
import type { ReportedTaskRow } from "./ReportedTaskRow";

/** A task a problem report names, with what the services logged about it. */
export interface FoundTask {
  task: ReportedTaskRow;
  logs: LogEntryRow[];
}
