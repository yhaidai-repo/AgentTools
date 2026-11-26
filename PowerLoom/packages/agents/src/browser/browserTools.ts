import type { ToolDefinition } from "@agenttools/runtime";
import type { AzureMcpInputSchema } from "@powerloom/azure";
import type { McpEndpoint, Viewport } from "@powerloom/browser";
import { z } from "zod";
import { jsonSchemaShape } from "../azure/jsonSchemaShape";
import type { AgentDeps } from "../models/AgentDeps";
import type { BrowserAccess } from "../models/BrowserAccess";
import type { DevHubAccess } from "../models/DevHubAccess";
import type { OutsideAccessContext } from "../models/OutsideAccessContext";
import type { OutsideResource } from "../models/OutsideResource";
import type { OutsideToolResult } from "../models/OutsideToolResult";
import { defineOutsideTool } from "../outsideAccess";
import { addRunOutputs } from "../tasks/runOutputs";
import { redactionValues, SECRETS_NEED_DEVHUB } from "./devHubSecrets";
import type { BrowserCase } from "./models/BrowserCase";
import type { PlaywrightMcpTool } from "./models/PlaywrightMcpTool";
import type { RecordingSettings } from "./models/RecordingSettings";
import { PlaywrightMcpClient } from "./PlaywrightMcpClient";
import { PLAYWRIGHT_MCP_TOOLS } from "./playwrightMcpTools";

// The MCP tools the agent doesn't get: the case's lifecycle and recordings are browser_open / browser_close here,
// code execution is not a test step, and the action recorder makes Playwright code nobody runs. The viewport stays the
// one the service fixed, or the page would no longer fill the video's frame (KI-031).
const HIDDEN_TOOLS = new Set(["browser_resize", "browser_close", "browser_start_video", "browser_stop_video", "browser_start_tracing", "browser_stop_tracing", "browser_video_chapter", "browser_video_show_actions", "browser_video_hide_actions", "browser_run_code_unsafe", "browser_start_recording", "browser_stop_recording", "browser_install"]);

// How the run reaches the open case's MCP; tests give a fake.
export type McpConnect = (endpoint: McpEndpoint) => Promise<Pick<PlaywrightMcpClient, "call" | "close">>;
const MAX_ANSWER_CHARS = 60_000;

// The browser tools (user decisions 2026-10-20, moved to PowerLoom 2026-10-30): the official Playwright MCP, started
// per case by PowerLoom's browser service and driven through its proxy, headless; video + trace per case; only the
// vault's browser origins are reachable; a password is typed from a DevHub value the agent never sees. Every call goes
// to the data access log under the browser kind.
export function createBrowserTools(deps: AgentDeps, context: OutsideAccessContext, access: BrowserAccess, devHub: DevHubAccess | null, owner: string, recording: RecordingSettings, connect: McpConnect = PlaywrightMcpClient.connect): ToolDefinition<any>[] {
  const open: BrowserCase = { name: null, client: null };

  return [
    browserOpenTool(deps, context, access, devHub, owner, recording, open, connect),
    browserCloseTool(deps, context, access, owner, recording, open),
    typeSecretTool(deps, context, access, devHub, owner, open),
    ...PLAYWRIGHT_MCP_TOOLS.filter((tool) => !HIDDEN_TOOLS.has(tool.name)).map((tool) => proxiedTool(deps, context, access, open, tool)),
  ];
}

function browserOpenTool(deps: AgentDeps, context: OutsideAccessContext, access: BrowserAccess, devHub: DevHubAccess | null, owner: string, recording: RecordingSettings, open: BrowserCase, connect: McpConnect) {
  return defineOutsideTool(deps.outside, context, {
    name: "browser_open",
    annotations: { readOnly: false },
    description: `Open a browser case (headless; ${recordedText(recording)} saved under the case's name) before any other browser_* tool. One case at a time: browser_close it before the next. The browser reaches only the vault's browser origins: ${originsText(access)}. localhost is the host PC: local services are at their URLs from list_services.`,
    input: { case: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/).describe("A short name for the recording, e.g. TC-1234 or login-happy-path") },
    resource: (input) => resourceOf(access, `browser:${input.case}`),
    request: (input) => `open ${input.case}`,
    handler: async (input) => {
      const opened = await access.client.openCase({ owner, case: input.case, runId: context.runId, allowedOrigins: access.allowedOrigins, redact: await redactionValues(devHub) });

      if (!opened.ok) {
        return failure(opened);
      }

      open.name = input.case;
      open.client = await connect(access.client.mcpEndpoint(owner));

      const problems = await startRecordings(open.client, opened.value.viewport, recording);

      return { text: `Case ${input.case} is open (headless, ${opened.value.viewport.width}×${opened.value.viewport.height}); recording ${recordedText(recording)}.${problems}` };
    },
  });
}

function browserCloseTool(deps: AgentDeps, context: OutsideAccessContext, access: BrowserAccess, owner: string, recording: RecordingSettings, open: BrowserCase) {
  return defineOutsideTool(deps.outside, context, {
    name: "browser_close",
    annotations: { readOnly: false },
    description: `Close the open browser case: its recording is written and listed with your run's outputs. Close every case you open, before the next one and before your report.${screenshotsText(recording)}`,
    input: closeInput(recording),
    resource: () => resourceOf(access, `browser:${open.name ?? "none"}`),
    request: () => `close ${open.name ?? "none"}`,
    handler: async (input: { failed?: boolean }) => {
      await open.client?.close();
      open.client = null;

      const closed = await access.client.closeCase(owner, keepsScreenshots(recording, input.failed === true));

      if (!closed.ok) {
        return failure(closed);
      }

      open.name = null;

      if (context.runId !== null) {
        await addRunOutputs(deps.db, context.runId, closed.value.artifacts);
      }

      return { text: `Closed ${closed.value.case}. Recording:\n${closed.value.artifacts.join("\n")}`, rows: closed.value.artifacts.length };
    },
  });
}

function typeSecretTool(deps: AgentDeps, context: OutsideAccessContext, access: BrowserAccess, devHub: DevHubAccess | null, owner: string, open: BrowserCase) {
  return defineOutsideTool(deps.outside, context, {
    name: "browser_type_secret",
    annotations: { readOnly: false },
    description: "Type a dev-secrets value (a username, a password, a key) into a field without seeing it: the value comes from DevHub and is typed by the browser service. Use it instead of browser_type or browser_fill_form for any value you have by a dev-secrets name: those tools would type the name itself. The field is the snapshot's ref, e.g. e12.",
    input: {
      element: z.string().min(1).describe("Human-readable description of the field, e.g. 'Password box of the sign-in form'"),
      target: z.string().min(1).describe("The field's ref from the snapshot, e.g. e12"),
      valueName: z.string().min(1).describe("The dev-secrets value to type, e.g. app-dev-password"),
      submit: z.boolean().optional().describe("Press Enter after typing"),
    },
    resource: () => resourceOf(access, `browser:${open.name ?? "none"}`),
    request: (input) => `type secret ${input.valueName} into ${input.target}`,
    handler: async (input) => {
      if (!open.name) {
        return noCase();
      }

      if (!devHub) {
        return { text: SECRETS_NEED_DEVHUB, isError: true };
      }

      const value = await devHub.client.secretValue(input.valueName);

      if (!value.ok) {
        return failure(value);
      }

      const typed = await access.client.typeText(owner, { element: input.element, target: input.target, text: value.value.value, submit: input.submit ?? false });

      return typed.ok ? { text: typed.value.text, isError: typed.value.isError } : failure(typed);
    },
  });
}

function proxiedTool(deps: AgentDeps, context: OutsideAccessContext, access: BrowserAccess, open: BrowserCase, tool: PlaywrightMcpTool) {
  return defineOutsideTool(deps.outside, context, {
    name: tool.name,
    description: tool.name === "browser_type" ? `${tool.description} Never type a password or key here: use browser_type_secret.` : tool.description,
    input: jsonSchemaShape(tool.inputSchema as unknown as AzureMcpInputSchema),
    // The catalog says which browser tools only look (snapshot, screenshot) and which act (click, type, fill).
    annotations: { readOnly: tool.readOnly },
    resource: () => resourceOf(access, `browser:${open.name ?? "none"}`),
    request: (input) => requestOf(tool, input),
    handler: async (input) => {
      if (!open.client) {
        return noCase();
      }

      const result = await open.client.call(tool.name, input);
      const cut = result.text.length > MAX_ANSWER_CHARS ? `\n\n[cut at ${MAX_ANSWER_CHARS} of ${result.text.length} characters]` : "";

      return { text: `${result.text.slice(0, MAX_ANSWER_CHARS)}${cut}`, images: result.images, isError: result.isError, truncated: cut.length > 0 };
    },
  });
}

// The trace attaches to each new page's screencast at its own small size, and the first one attached sets the frame size
// for both (Playwright 1.64, the pinned MCP 0.0.83): with the page opened first, the video attaches first and gets the whole viewport (KI-031).
async function startRecordings(client: Pick<PlaywrightMcpClient, "call">, viewport: Viewport, recording: RecordingSettings): Promise<string> {
  const results = [];

  if (recording.video) {
    results.push(await client.call("browser_navigate", { url: "about:blank" }));
    results.push(await client.call("browser_start_video", { size: viewport }));
  }

  if (recording.trace) {
    results.push(await client.call("browser_start_tracing", {}));
  }

  const problems = results.filter((result) => result.isError).map((result) => result.text);

  return problems.length === 0 ? "" : ` Recording problems: ${problems.join("; ")}`;
}

function recordedText(recording: RecordingSettings): string {
  const parts = [recording.video && "video", recording.trace && "trace"].filter(Boolean);

  return parts.length > 0 ? parts.join(" + ") : "no video or trace";
}

function screenshotsText(recording: RecordingSettings): string {
  if (recording.screenshots === "off") {
    return " Screenshots are not kept with the run (the agent's recording settings).";
  }

  return recording.screenshots === "failedOnly" ? " Screenshots are kept only for a case that failed or found a bug: pass failed=true then." : "";
}

function closeInput(recording: RecordingSettings): Record<string, z.ZodOptional<z.ZodBoolean>> {
  if (recording.screenshots !== "failedOnly") {
    return {};
  }

  return { failed: z.boolean().optional().describe("true when the case failed or found a bug: its screenshots are kept as evidence") };
}

function keepsScreenshots(recording: RecordingSettings, failed: boolean): boolean {
  return recording.screenshots === "always" || (recording.screenshots === "failedOnly" && failed);
}

// The log keeps what was done, never what was typed: a value may be an id, a name or a secret.
function requestOf(tool: PlaywrightMcpTool, input: Record<string, unknown>): string {
  const shown = Object.entries(input).filter(([key]) => ["url", "target", "element", "key", "action", "time", "text"].includes(key) && !(tool.name === "browser_type" && key === "text")).map(([key, value]) => `${key}=${String(value).slice(0, 80)}`);

  return `${tool.name} ${shown.join(" ")}`.trim();
}

function originsText(access: BrowserAccess): string {
  return access.allowedOrigins.length > 0 ? access.allowedOrigins.join(", ") : "none yet (Configuration → Agents → Browser)";
}

function noCase(): OutsideToolResult {
  return { text: "No browser case is open: call browser_open first.", isError: true };
}

function failure(answer: { message: string; denied: boolean }): OutsideToolResult {
  return { text: answer.message, isError: true, denied: answer.denied };
}

function resourceOf(access: BrowserAccess, resource: string): OutsideResource {
  return { kind: "browser", resource, target: access.url };
}
