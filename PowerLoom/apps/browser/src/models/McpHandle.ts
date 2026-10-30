// A started MCP process as the registry uses it; tests give a fake.
export interface McpHandle {
  port: number;
  hasExited: boolean;
  stop(): Promise<void>;
}
