import type { EventSequence } from "../../../EventSequence";
import type { AgentRequest } from "../../../models/AgentRequest";
import type { RunAbort } from "../../../RunAbort";
import type { MessageMapper } from "../MessageMapper";
import type { SubAgentCap } from "../SubAgentCap";
import type { ToolReports } from "../ToolReports";

// What one run's queries share.
export interface ClaudeRun {
  request: AgentRequest;
  abort: RunAbort;
  events: EventSequence;
  mapper: MessageMapper;
  reports: ToolReports;
  subAgents: SubAgentCap;
}
