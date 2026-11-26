import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PgDialect } from "drizzle-orm/pg-core";
import type { BrowserClient, McpEndpoint } from "@powerloom/browser";
import type { DevHubClient } from "@powerloom/devhub";
import type { DataAccessLog } from "../DataAccessLog";
import type { AgentDeps } from "../models/AgentDeps";
import type { DataAccessEntry } from "../models/DataAccessEntry";
import type { DevHubAccess } from "../models/DevHubAccess";
import { createBrowserTools } from "./browserTools";
import type { McpCallResult } from "./models/McpCallResult";
import type { RecordingSettings } from "./models/RecordingSettings";

const context = { vault: "work-projects", agentId: "autotest", runId: 7, owner: "powerloom-run-7", taskId: "TT-1-001", pbiId: 1 };
const status = { owner: "powerloom-run-7", case: "TC-1234", runId: 7, startedAt: "", expiresAt: "", mcpSessionKnown: false, viewport: { width: 1440, height: 900 } };
const EVERYTHING: RecordingSettings = { video: true, trace: true, screenshots: "always" };
const ORIGINS = ["http://localhost:5000"];

function devHubAnswering(): DevHubAccess {
  const client = {
    secretValue: async (name: string) => ({ ok: true as const, value: { value: `value-of-${name}` } }),
    redactionValues: async () => ({ ok: true as const, value: { values: ["pa55word"] } }),
  } as unknown as DevHubClient;

  return { client, url: "http://devhub", buildUnpushedBranches: false };
}

function harness(answers: Record<string, McpCallResult> = {}, devHub: DevHubAccess | null = devHubAnswering(), recording: RecordingSettings = EVERYTHING) {
  const entries: DataAccessEntry[] = [];
  const outputs: string[][] = [];
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const service: Record<string, unknown> = {};
  const log = { record: async (entry: DataAccessEntry) => { entries.push(entry); } } as unknown as DataAccessLog;
  const db = { update: () => ({ set: (row: { outputs: Parameters<PgDialect["sqlToQuery"]>[0] }) => ({ where: async () => { outputs.push(JSON.parse(new PgDialect().sqlToQuery(row.outputs).params[0] as string)); } }) }) };
  const deps = { outside: { log, requests: { request: async () => ({ id: "HT-1-001", created: true }) } }, db } as unknown as AgentDeps;
  const client = {
    openCase: async (request: unknown) => { service.opened = request; return { ok: true as const, value: status }; },
    closeCase: async (owner: string, keepScreenshots: boolean) => { service.closed = owner; service.keptScreenshots = keepScreenshots; return { ok: true as const, value: { case: "TC-1234", artifacts: ["/recordings/powerloom-run-7/TC-1234/video.webm", "/recordings/powerloom-run-7/TC-1234/trace.zip"] } }; },
    typeText: async (owner: string, request: unknown) => { service.typed = { owner, request }; return { ok: true as const, value: { text: "Typed <secret>.", isError: false } }; },
    mcpEndpoint: (owner: string): McpEndpoint => ({ url: `http://browser/cases/${owner}/mcp`, headers: { Authorization: "Bearer t" } }),
  } as unknown as BrowserClient;
  const mcp = { call: async (name: string, args: Record<string, unknown>) => { calls.push({ name, args }); return answers[name] ?? { text: `${name} done`, images: [], isError: false }; }, close: async () => {} };
  const connected: McpEndpoint[] = [];
  const tools = createBrowserTools(deps, context, { client, url: "http://browser:3400", allowedOrigins: ORIGINS }, devHub, "powerloom-run-7", recording, async (endpoint) => { connected.push(endpoint); return mcp; });

  return { tool: (name: string) => tools.find((tool) => tool.name === name)!, tools, entries, outputs, calls, service, connected };
}

describe("createBrowserTools", () => {
  it("offers the case tools and the MCP's tools, without the hidden ones", () => {
    const names = harness().tools.map((tool) => tool.name);

    assert.deepEqual(names.slice(0, 3), ["browser_open", "browser_close", "browser_type_secret"]);
    assert.ok(names.includes("browser_navigate") && names.includes("browser_click") && names.includes("browser_take_screenshot"));
    assert.ok(!names.includes("browser_start_video") && !names.includes("browser_run_code_unsafe") && !names.includes("browser_resize"));
  });

  it("refuses an MCP tool while no case is open", async () => {
    const result = await harness().tool("browser_navigate").handler({ url: "https://localhost:5001" });

    assert.equal(result.isError, true);
    assert.match(result.text, /browser_open first/);
  });

  it("opens the run's case with the vault's origins and DevHub's redaction values, connects to its MCP and starts the recordings", async () => {
    const { tool, calls, service, entries, connected } = harness();

    const result = await tool("browser_open").handler({ case: "TC-1234" });

    assert.deepEqual(service.opened, { owner: "powerloom-run-7", case: "TC-1234", runId: 7, allowedOrigins: ORIGINS, redact: ["pa55word"] });
    assert.equal(connected[0].url, "http://browser/cases/powerloom-run-7/mcp");
    assert.deepEqual(calls.map((call) => call.name), ["browser_navigate", "browser_start_video", "browser_start_tracing"]);
    assert.deepEqual(calls[1].args, { size: { width: 1440, height: 900 } });
    assert.match(result.text, /^Case TC-1234 is open \(headless, 1440×900\); recording video \+ trace\./);
    assert.equal(entries[0].resource, "browser:TC-1234");
    assert.equal(entries[0].kind, "browser");
  });

  it("records only what the agent's settings switch on", async () => {
    const traceOnly = harness({}, null, { ...EVERYTHING, video: false });
    const nothing = harness({}, null, { ...EVERYTHING, video: false, trace: false });

    await traceOnly.tool("browser_open").handler({ case: "TC-1234" });

    const result = await nothing.tool("browser_open").handler({ case: "TC-1234" });

    assert.deepEqual(traceOnly.calls.map((call) => call.name), ["browser_start_tracing"]);
    assert.deepEqual(nothing.calls, []);
    assert.match(result.text, /recording no video or trace\./);
  });

  it("opens without redaction values while DevHub is off", async () => {
    const { tool, service } = harness({}, null);

    await tool("browser_open").handler({ case: "TC-1234" });

    assert.deepEqual((service.opened as { redact: string[] }).redact, []);
  });

  it("passes an MCP tool's text and images on, and logs what was done but not what was typed", async () => {
    const { tool, entries } = harness({ browser_take_screenshot: { text: "### Result", images: [{ data: "iVBOR", mimeType: "image/png" }], isError: false } });
    await tool("browser_open").handler({ case: "TC-1234" });

    const shot = await tool("browser_take_screenshot").handler({ type: "png" });
    await tool("browser_type").handler({ element: "User name", target: "e5", text: "john" });

    assert.deepEqual(shot.images, [{ data: "iVBOR", mimeType: "image/png" }]);
    assert.equal(entries.at(-1)?.request, "browser_type element=User name target=e5");
  });

  it("types a DevHub value through the browser service, never through the agent's MCP session", async () => {
    const { tool, calls, service } = harness();
    await tool("browser_open").handler({ case: "TC-1234" });

    const result = await tool("browser_type_secret").handler({ element: "Password", target: "e6", valueName: "app-dev-password" });

    assert.deepEqual(service.typed, { owner: "powerloom-run-7", request: { element: "Password", target: "e6", text: "value-of-app-dev-password", submit: false } });
    assert.ok(!calls.some((call) => call.name === "browser_type"));
    assert.equal(result.text, "Typed <secret>.");
  });

  it("says secrets need DevHub while it is off", async () => {
    const { tool, service } = harness({}, null);
    await tool("browser_open").handler({ case: "TC-1234" });

    const result = await tool("browser_type_secret").handler({ element: "Password", target: "e6", valueName: "app-dev-password" });

    assert.equal(result.isError, true);
    assert.match(result.text, /^Secrets need DevHub/);
    assert.equal(service.typed, undefined);
  });

  it("closes the case and lists the recording among the run's outputs", async () => {
    const { tool, outputs, service } = harness();
    await tool("browser_open").handler({ case: "TC-1234" });

    const result = await tool("browser_close").handler({});

    assert.equal(service.closed, "powerloom-run-7");
    assert.deepEqual(outputs, [["/recordings/powerloom-run-7/TC-1234/video.webm", "/recordings/powerloom-run-7/TC-1234/trace.zip"]]);
    assert.match(result.text, /^Closed TC-1234\./);
    assert.equal(service.keptScreenshots, true);
  });

  it("keeps screenshots only of a failed case when the settings say so, and none when they are off", async () => {
    const failedOnly = harness({}, null, { ...EVERYTHING, screenshots: "failedOnly" });
    const off = harness({}, null, { ...EVERYTHING, screenshots: "off" });
    const kept: unknown[] = [];

    for (const failed of [false, true]) {
      await failedOnly.tool("browser_open").handler({ case: "TC-1234" });
      await failedOnly.tool("browser_close").handler({ failed });
      kept.push(failedOnly.service.keptScreenshots);
    }

    await off.tool("browser_open").handler({ case: "TC-1234" });
    await off.tool("browser_close").handler({});

    assert.deepEqual(kept, [false, true]);
    assert.equal(off.service.keptScreenshots, false);
    assert.match(failedOnly.tool("browser_close").description, /pass failed=true/);
  });
});
