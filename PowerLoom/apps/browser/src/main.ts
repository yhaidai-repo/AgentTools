import { mkdir } from "node:fs/promises";
import { CaseRegistry } from "./cases/CaseRegistry";
import { McpProcess } from "./cases/McpProcess";
import { configFromEnv } from "./config";
import { BrowserHttpServer } from "./http/BrowserHttpServer";
import { BrowserRoutes } from "./http/BrowserRoutes";

const CHECK_IDLE_EVERY_MS = 30_000;

// The browser service (docs/browser-service.md): the agents' browser, one Playwright MCP with a headless Chromium per
// case, reached by the agent-runner and the MCP server with a token. Its only way out is the browser egress proxy.
const config = configFromEnv();
const registry = new CaseRegistry(config, McpProcess.start);

await mkdir(config.recordingsRoot, { recursive: true });

const server = new BrowserHttpServer(new BrowserRoutes(registry, config), config.token);
const reaper = setInterval(() => void closeIdle(), CHECK_IDLE_EVERY_MS);

server.listen(config.port);
console.log(`browser service started on ${config.port}; up to ${config.maxCases} cases, out through ${config.proxyUrl}`);

process.once("SIGTERM", stop);
process.once("SIGINT", stop);

async function closeIdle(): Promise<void> {
  try {
    const owners = await registry.closeIdle();

    owners.forEach((owner) => console.log(`closed the idle browser case of ${owner}`));
  } catch (error) {
    console.error("closing idle browser cases failed:", error);
  }
}

// A stop closes every case, so its recording is written.
async function stop(): Promise<void> {
  clearInterval(reaper);
  await registry.closeAll();
  await server.close();
  process.exit(0);
}
