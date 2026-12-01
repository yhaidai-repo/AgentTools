import { mkdtempSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { BrowserConfig } from "../models/BrowserConfig";
import type { McpHandle } from "../models/McpHandle";
import type { McpLaunch } from "../models/McpLaunch";

export const SECRET = "proxy-secret";

export interface FakeMcps {
  launches: McpLaunch[];
  configs: unknown[];
  calls: { tool: string; args: Record<string, unknown> }[];
  start: (launch: McpLaunch) => Promise<McpHandle>;
}

export function testConfig(firstMcpPort: number, maxCases = 2): BrowserConfig {
  return { token: "t", port: 0, recordingsRoot: mkdtempSync(join(tmpdir(), "browser-test-")), settingsRoot: mkdtempSync(join(tmpdir(), "browser-settings-")), mcpCli: "/mcp/cli.js", firstMcpPort, maxCases, idleMinutes: 30, proxyUrl: "http://browser-egress:3129", proxySecret: SECRET, viewport: { width: 1280, height: 800 }, timeZone: "Asia/Bangkok" };
}

// A stand-in for the Playwright MCP: hands out a session id, answers tools/call with what it was asked, and records the
// service's own calls, so the tests see the proxy and the registry without a browser.
export function fakeMcps(): FakeMcps {
  const fake: FakeMcps = { launches: [], configs: [], calls: [], start: async (launch) => startFake(fake, launch) };

  return fake;
}

async function startFake(fake: FakeMcps, launch: McpLaunch): Promise<McpHandle> {
  fake.launches.push(launch);
  fake.configs.push(JSON.parse(await readFile(launch.configFile, "utf8")));

  const server = createServer((request, response) => void answer(fake, request, response));

  await new Promise<void>((resolve) => server.listen(launch.port, "127.0.0.1", resolve));

  return handleOf(server, launch.port);
}

async function answer(fake: FakeMcps, request: IncomingMessage, response: ServerResponse): Promise<void> {
  const chunks: Buffer[] = [];

  for await (const chunk of request) {
    chunks.push(chunk as Buffer);
  }

  const call = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}") as { id?: number; params?: { name: string; arguments: Record<string, unknown> } };

  fake.calls.push({ tool: call.params?.name ?? "", args: call.params?.arguments ?? {} });
  response.writeHead(200, { "Content-Type": "text/event-stream", "Mcp-Session-Id": "session-1" });
  response.end(`data: ${JSON.stringify({ jsonrpc: "2.0", id: call.id, result: { content: [{ type: "text", text: `did ${call.params?.name} ${JSON.stringify(call.params?.arguments ?? {})}` }] } })}\n\n`);
}

function handleOf(server: Server, port: number): McpHandle {
  let stopped = false;

  return {
    port,
    get hasExited() {
      return stopped;
    },
    stop: async () => {
      stopped = true;
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}
