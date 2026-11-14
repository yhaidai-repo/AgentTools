import type { ToolDefinition } from "@agenttools/runtime";

// The runtime's docs, code and skill tools only read but carry no annotations of their own, so the agents mark them here.
export function readOnlyTools(tools: ToolDefinition<any>[]): ToolDefinition<any>[] {
  return tools.map((tool) => ({ ...tool, annotations: tool.annotations ?? { readOnly: true } }));
}
