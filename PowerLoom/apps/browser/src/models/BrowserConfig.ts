import type { Viewport } from "./Viewport";

// The browser service's settings, from its environment (compose service `browser`).
export interface BrowserConfig {
  token: string;
  port: number;
  recordingsRoot: string;
  /** Where each case's MCP config and secrets file live until it closes; never under the recordings. */
  settingsRoot: string;
  mcpCli: string;
  firstMcpPort: number;
  maxCases: number;
  idleMinutes: number;
  proxyUrl: string;
  proxySecret: string;
  /** The IANA zone every case's page runs in (POWERLOOM_TIME_ZONE, this PC's): recordings show the user's local times, not the container's UTC. */
  timeZone: string;
  /** Every case's viewport; the agent records the video at this size. */
  viewport: Viewport;
}
