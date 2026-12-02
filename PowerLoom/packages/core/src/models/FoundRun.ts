import type { StoredTraceEvent } from "@agenttools/usage";
import type { LogEntryRow } from "./LogEntryRow";
import type { ReportedRunRow } from "./ReportedRunRow";
import type { ToolCallRow } from "./ToolCallRow";
import type { ToolFailureCount } from "./ToolFailureCount";

/** A run a problem report is about, with what PowerLoom recorded of it, before it is redacted and cut. */
export interface FoundRun {
  run: ReportedRunRow;
  /** Its trace; null where traces aren't available. */
  trace: StoredTraceEvent[] | null;
  toolCounts: ToolFailureCount[];
  /** Its latest tool calls, newest first. */
  toolCalls: ToolCallRow[];
  /** What the services logged about it or its task since it started. */
  logs: LogEntryRow[];
}
