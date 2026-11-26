import type { Viewport } from "./Viewport";

// How one case's Playwright MCP starts: the pinned CLI, its own loopback port, the case's recordings folder, and the
// files with its proxy pass (config) and its redaction values (secrets, absent without DevHub).
export interface McpLaunch {
  cli: string;
  port: number;
  folder: string;
  configFile: string;
  secretsFile: string | null;
  viewport: Viewport;
}
