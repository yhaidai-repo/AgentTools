// The browser service's settings, from its environment (compose service `browser`).
export interface BrowserConfig {
  token: string;
  port: number;
  recordingsRoot: string;
  mcpCli: string;
  firstMcpPort: number;
  maxCases: number;
  idleMinutes: number;
  proxyUrl: string;
  proxySecret: string;
}
