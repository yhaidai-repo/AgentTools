import type { StoredTraceEvent, UsageRecord } from "@agenttools/usage";
import type { ConversationFacts } from "./ConversationFacts";
import type { CoordinationRecord } from "./CoordinationRecord";
import type { RunCaptureView } from "./RunCaptureView";
import type { RunAgentSessionView } from "./RunAgentSessionView";
import type { RunFailureReportView } from "./RunFailureReportView";
import type { RunListRow } from "./RunListRow";
import type { RunOutputsView } from "./RunOutputsView";
import type { RunSessionTrace } from "./RunSessionTrace";
import type { RunTurnLimits } from "./RunTurnLimits";

// Everything a run's page shows, read once: the run and its task, its usage once it ended, the uncut trace with the
// sessions built from it, the conversation it belongs to, what it made and what the agent reported.
export interface RunPageData {
  run: RunListRow["run"];
  task: RunListRow["task"];
  usage: UsageRecord | undefined;
  /** The last events of the trace; fewer than `totalEvents` when the run is long. */
  trace: StoredTraceEvent[];
  totalEvents: number;
  /** Read over the whole run, not from `trace`. */
  turnLimits: RunTurnLimits;
  sessions: RunSessionTrace;
  conversation: ConversationFacts | null;
  outputs: RunOutputsView;
  captures: RunCaptureView[];
  reports: RunFailureReportView[];
  /** What the run asked other agents live, oldest first. */
  agentSessions: RunAgentSessionView[];
  /** The decisions the run recorded and the checklist it saved with its task; null when it did neither. */
  coordination: CoordinationRecord | null;
}
