import type { McpSession } from "../cases/McpSession";
import type { McpHandle } from "./McpHandle";

// A case the registry holds: whose it is, where it records, its MCP, the session the agent opened, and its clock.
export interface OpenCase {
  owner: string;
  case: string;
  runId: number | null;
  folder: string;
  settingsDir: string;
  port: number;
  process: McpHandle;
  session: McpSession;
  startedAt: Date;
  lastCallAt: Date;
}
