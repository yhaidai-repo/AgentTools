import type { McpLaunch } from "../models/McpLaunch";

// devtools: video and tracing; vision: coordinate clicks for canvases.
const CAPABILITIES = "devtools,vision";
// Playwright sends the pass as the proxy password once the proxy asks (407).
const PROXY_USER = "case";

// Headless only (the container has no screen). HTTPS errors are ignored: local apps use dev certificates the container
// doesn't trust, and the egress proxy, not the certificate, decides where the browser may go. The MCP checks the Host
// header; the service calls it at the loopback address it listens on.
export function mcpArguments(launch: McpLaunch): string[] {
  const secrets = launch.secretsFile ? ["--secrets", launch.secretsFile] : [];
  const address = `127.0.0.1:${launch.port}`;
  const viewport = `${launch.viewport.width}x${launch.viewport.height}`;

  return [launch.cli, "--browser", "chromium", "--headless", "--host", "127.0.0.1", "--port", String(launch.port), "--allowed-hosts", address, "--output-dir", launch.folder, "--isolated", "--viewport-size", viewport, "--caps", CAPABILITIES, "--ignore-https-errors", "--config", launch.configFile, ...secrets];
}

// The part of the MCP's config the CLI can't carry: the proxy with the case's signed pass, and the zone the page runs in.
export function mcpConfigOf(proxyServer: string, pass: string, timeZone: string): Record<string, unknown> {
  return { browser: { launchOptions: { proxy: { server: proxyServer, username: PROXY_USER, password: pass } }, contextOptions: { timezoneId: timeZone } } };
}

// The MCP's --secrets file: each value under a name of its own, so the MCP replaces it in every answer. A value with a
// line break can't be one line of the file and is left out.
export function secretsFileText(values: string[]): string {
  const lines = values.filter((value) => !/[\r\n]/.test(value)).map((value, index) => `SECRET_${index + 1}=${value}`);

  return `${lines.join("\n")}\n`;
}
