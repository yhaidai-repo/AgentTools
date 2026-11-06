import type { ToolDefinition } from "@agenttools/runtime";
import type { RunEstimate } from "./RunEstimate";

// The tool that ends a run's work refuses until record_estimate was called, when the run is offered it.
export function withEstimateFirst(tool: ToolDefinition<any>, estimate: RunEstimate): ToolDefinition<any> {
  return {
    ...tool,
    handler: async (input) => (estimate.isMissing ? { text: `Not saved: record the estimate first (record_estimate, both values), then call ${tool.name} again.`, isError: true } : tool.handler(input)),
  };
}
