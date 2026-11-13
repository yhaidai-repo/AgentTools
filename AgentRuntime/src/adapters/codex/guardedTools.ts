import { randomUUID } from "node:crypto";
import type { ToolDefinition } from "../../models/ToolDefinition";
import type { ToolPolicy } from "../../models/ToolPolicy";
import type { ToolResult } from "../../models/ToolResult";
import type { ToolHandler } from "./models/ToolHandler";

// Codex has no hook before an MCP tool call, so the policy runs in front of the handler: a denial is the call's error
// result, with the policy's reason, and the handler never runs.
export async function denial(policy: ToolPolicy, name: string, input: unknown): Promise<ToolResult | null> {
  const decision = await policy({ callId: randomUUID(), name, input, taskId: null, agentType: null });

  return decision.allow ? null : { text: decision.reason, isError: true };
}

export function guardedHandler(policy: ToolPolicy, name: string, handler: ToolHandler): ToolHandler {
  return async (input, call) => (await denial(policy, name, input)) ?? handler(input, call);
}

export function guardedTools(tools: ToolDefinition<any>[], policy: ToolPolicy): ToolDefinition<any>[] {
  return tools.map((tool) => ({ ...tool, handler: guardedHandler(policy, tool.name, tool.handler) }));
}
