import type { ToolCallContext } from "../../../models/ToolCallContext";
import type { ToolResult } from "../../../models/ToolResult";

export type ToolHandler = (input: any, call?: ToolCallContext) => Promise<ToolResult>;
