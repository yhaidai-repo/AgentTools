import type { UsageRecord } from "@agenttools/usage";
import type { AgentRunRow } from "./AgentRunRow";
import type { RerunCandidate } from "./RerunCandidate";

// One row of the Runs tab: the run, the task it worked on, and its usage record once it ended.
export interface RunListRow {
  run: AgentRunRow;
  task: RerunCandidate | null;
  usage: UsageRecord | null;
}
