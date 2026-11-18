import type { AgentDefinition } from "@agenttools/config";
import type { ToolDefinition } from "@agenttools/runtime";
import type { RunWriter } from "../toolset/models/RunWriter";
import type { ResultFormat } from "../result/models/ResultFormat";
import { INSPECTION_FORMAT } from "./InspectionFormat";

export const INSPECTION_REPORT_INTEGRATION = "inspectionReport";

/** The form the agent's Config puts on write_result: from its grant alone, so an agent session's worker (which has no writers) is held to it too. */
export function resultFormatOf(agent: AgentDefinition): ResultFormat | null {
  return agent.capabilities.integrations?.[INSPECTION_REPORT_INTEGRATION] === true ? INSPECTION_FORMAT : null;
}

// The grant that holds write_result to the report form. It has no tool of its own and stores nothing itself: write_result's result is the report.
export class InspectionWriter implements RunWriter {
  readonly integration = INSPECTION_REPORT_INTEGRATION;
  readonly resultFormat: ResultFormat = INSPECTION_FORMAT;

  tools(): ToolDefinition<any>[] {
    return [];
  }

  async commit(): Promise<string[]> {
    return [];
  }
}
