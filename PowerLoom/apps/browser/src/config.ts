import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { BrowserConfig } from "./models/BrowserConfig";
import type { Viewport } from "./models/Viewport";

// One viewport for every case (KI-031): the video is recorded at the same size, so the page fills its frame; 1280×800 (the Demonstration renderer's frame, so it never resizes) shows
// most of a form without scrolling.
const CASE_VIEWPORT: Viewport = { width: 1280, height: 800 };

export function configFromEnv(): BrowserConfig {
  return {
    token: required("BROWSER_TOKEN"),
    port: number("BROWSER_PORT", 3400),
    recordingsRoot: process.env.BROWSER_RECORDINGS || "/recordings",
    settingsRoot: join(tmpdir(), "powerloom-browser"),
    mcpCli: process.env.BROWSER_MCP_CLI || pinnedMcpCli(),
    firstMcpPort: number("BROWSER_MCP_FIRST_PORT", 8931),
    maxCases: number("BROWSER_MAX_CASES", 4),
    idleMinutes: number("BROWSER_IDLE_MINUTES", 30),
    proxyUrl: process.env.BROWSER_PROXY_URL || "http://browser-egress:3129",
    proxySecret: required("BROWSER_PROXY_SECRET"),
    viewport: CASE_VIEWPORT,
    timeZone: zoneOf(process.env.POWERLOOM_TIME_ZONE),
  };
}

// The MCP this package pins (package.json), started per case.
function pinnedMcpCli(): string {
  return join(dirname(createRequire(import.meta.url).resolve("@playwright/mcp/package.json")), "cli.js");
}

// The zone of the PC PowerLoom runs on (same rule as hostTimeZone in @powerloom/core, which this image doesn't carry): UTC when none or unknown.
export function zoneOf(configured: string | undefined): string {
  const zone = configured?.trim();

  return zone && isKnownZone(zone) ? zone : "UTC";
}

function isKnownZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });

    return true;
  } catch {
    return false;
  }
}

function required(name: string): string {
  const value = process.env[name];

  if (!value) {
    throw new Error(`${name} is not set`);
  }

  return value;
}

function number(name: string, fallback: number): number {
  const value = Number(process.env[name]);

  return Number.isFinite(value) && value > 0 ? value : fallback;
}
