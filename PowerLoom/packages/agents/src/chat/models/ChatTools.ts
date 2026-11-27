import type { ToolDefinition } from "@agenttools/runtime";
import type { OfferedTool } from "@powerloom/core";

/** Tools a chat session is given, and what gave each (for the Tools tab). */
export interface ChatTools {
  tools: ToolDefinition<any>[];
  offered: OfferedTool[];
}
