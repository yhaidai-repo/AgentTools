import type { AzureMcpAnswer } from "./AzureMcpAnswer";
import type { AzureMcpTool } from "./AzureMcpTool";

// What the Azure tools need from a server: its tool list, a call that never throws, and a close. The process behind it
// may be started per run (`AzureMcpServer`) or started on demand and stopped when idle (the MCP server's shared one).
export interface AzureToolServer {
  tools(): AzureMcpTool[];
  call(name: string, args: Record<string, unknown>): Promise<AzureMcpAnswer>;
  close(): Promise<void>;
}
