import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { proxyTokenOf } from "@powerloom/sandbox";
import type { BrowserConfig } from "../models/BrowserConfig";
import type { CaseStatus } from "../models/CaseStatus";
import type { ClosedCase } from "../models/ClosedCase";
import type { McpHandle } from "../models/McpHandle";
import type { McpLaunch } from "../models/McpLaunch";
import type { McpToolAnswer } from "../models/McpToolAnswer";
import type { OpenCase } from "../models/OpenCase";
import type { OpenCaseRequest } from "../models/OpenCaseRequest";
import type { Outcome } from "../models/Outcome";
import type { TypeRequest } from "../models/TypeRequest";
import { filesUnder, removeCaseSettings, removeScreenshots, writeCaseSettings, zipTrace } from "./caseFiles";
import { McpSession } from "./McpSession";
import { PortPool } from "./PortPool";

export type McpStarter = (launch: McpLaunch) => Promise<McpHandle>;

// A case's pass outlives any run: the idle timeout, not the pass, ends a case nobody uses.
const PASS_LIFETIME_MS = 24 * 60 * 60_000;
const GRACEFUL_CLOSE_MS = 20_000;
const CLOSING_TOOLS = ["browser_stop_video", "browser_stop_tracing", "browser_close"];
const REDACTED = "<secret>";

// The open browser cases, one per owner (a run or a chat session), each with its own Playwright MCP. A case closes when
// its owner closes it, when nobody touched it for the idle time, or when the service stops; the recording is written
// then, into the owner's folder of the recordings volume.
export class CaseRegistry {
  private readonly cases = new Map<string, OpenCase>();
  private readonly ports: PortPool;

  constructor(
    private readonly config: BrowserConfig,
    private readonly startMcp: McpStarter,
    private readonly now: () => Date = () => new Date(),
  ) {
    this.ports = new PortPool(config.firstMcpPort, config.maxCases);
  }

  async open(request: OpenCaseRequest): Promise<Outcome<CaseStatus>> {
    const existing = this.cases.get(request.owner);

    if (existing) {
      return { ok: false, status: 409, reason: `${request.owner} has a browser case open (${existing.case}). Close it first.` };
    }

    const port = this.ports.take();

    if (port === null) {
      return { ok: false, status: 503, reason: `${this.config.maxCases} browser cases are open, the most the service runs at once. Try again when one closes.` };
    }

    return this.start(request, port);
  }

  // The agent's way in: the case's MCP port, and the call counts as use.
  caseFor(owner: string): OpenCase | null {
    const open = this.cases.get(owner) ?? null;

    if (open) {
      open.lastCallAt = this.now();
    }

    return open;
  }

  status(owner: string): Outcome<CaseStatus> {
    const open = this.cases.get(owner);

    return open ? { ok: true, value: this.statusOf(open) } : noCase(owner);
  }

  list(): CaseStatus[] {
    return [...this.cases.values()].map((open) => this.statusOf(open));
  }

  async type(owner: string, request: TypeRequest): Promise<Outcome<McpToolAnswer>> {
    const open = this.caseFor(owner);

    if (!open) {
      return noCase(owner);
    }

    const answer = await open.session.callTool("browser_type", { element: request.element, target: request.target, text: request.text, submit: request.submit });

    // The MCP redacts known secrets itself; this is the belt to its braces.
    return { ok: true, value: { ...answer, text: answer.text.split(request.text).join(REDACTED) } };
  }

  // The agent's recording settings may drop the case's screenshots (KI-031); a case the service closes itself keeps them.
  async close(owner: string, keepScreenshots = true): Promise<Outcome<ClosedCase>> {
    const open = this.cases.get(owner);

    if (!open) {
      return noCase(owner);
    }

    return { ok: true, value: await this.finish(open, keepScreenshots) };
  }

  async closeIdle(): Promise<string[]> {
    const idle = [...this.cases.values()].filter((open) => this.expiresAt(open) <= this.now() || open.process.hasExited);

    for (const open of idle) {
      await this.finish(open);
    }

    return idle.map((open) => open.owner);
  }

  async closeAll(): Promise<void> {
    await Promise.all([...this.cases.values()].map((open) => this.finish(open)));
  }

  isOpen(owner: string): boolean {
    return this.cases.has(owner);
  }

  private async start(request: OpenCaseRequest, port: number): Promise<Outcome<CaseStatus>> {
    const folder = join(this.config.recordingsRoot, request.owner, request.case);

    try {
      const open = await this.launch(request, port, folder);

      this.cases.set(request.owner, open);

      return { ok: true, value: this.statusOf(open) };
    } catch (error) {
      this.ports.release(port);

      return { ok: false, status: 500, reason: `The browser case didn't start: ${(error as Error).message}` };
    }
  }

  private async launch(request: OpenCaseRequest, port: number, folder: string): Promise<OpenCase> {
    const pass = proxyTokenOf(this.config.proxySecret, request.allowedOrigins, new Date(this.now().getTime() + PASS_LIFETIME_MS));
    const settings = await writeCaseSettings(this.config.settingsRoot, request.owner, this.config.proxyUrl, pass, this.config.timeZone, request.redact);

    await mkdir(folder, { recursive: true });

    const mcp = await this.startMcp({ cli: this.config.mcpCli, port, folder, configFile: settings.configFile, secretsFile: settings.secretsFile, viewport: this.config.viewport });
    const startedAt = this.now();

    return { owner: request.owner, case: request.case, runId: request.runId, folder, settingsDir: settings.dir, port, process: mcp, session: new McpSession(port), startedAt, lastCallAt: startedAt };
  }

  // The recordings are written when the MCP stops them and closes the browser, so that comes before the stop; a case the
  // agent never drove (no session) has nothing to stop.
  private async finish(open: OpenCase, keepScreenshots = true): Promise<ClosedCase> {
    this.cases.delete(open.owner);
    await stopRecordings(open);
    await open.process.stop();
    this.ports.release(open.port);
    await zipTrace(open.folder);
    await removeCaseSettings(open.settingsDir);

    if (!keepScreenshots) {
      await removeScreenshots(open.folder);
    }

    return { case: open.case, artifacts: await filesUnder(open.folder) };
  }

  private statusOf(open: OpenCase): CaseStatus {
    return { owner: open.owner, case: open.case, runId: open.runId, startedAt: open.startedAt.toISOString(), expiresAt: this.expiresAt(open).toISOString(), mcpSessionKnown: open.session.sessionId !== null, viewport: this.config.viewport };
  }

  private expiresAt(open: OpenCase): Date {
    return new Date(open.lastCallAt.getTime() + this.config.idleMinutes * 60_000);
  }
}

async function stopRecordings(open: OpenCase): Promise<void> {
  if (open.session.sessionId === null || open.process.hasExited) {
    return;
  }

  for (const tool of CLOSING_TOOLS) {
    await callQuietly(open.session, tool);
  }
}

async function callQuietly(session: McpSession, tool: string): Promise<void> {
  try {
    await session.callTool(tool, {}, GRACEFUL_CLOSE_MS);
  } catch (error) {
    console.error(`${tool} on close failed: ${(error as Error).message}`);
  }
}

function noCase<T>(owner: string): Outcome<T> {
  return { ok: false, status: 404, reason: `${owner} has no browser case open (browser_open opens one).` };
}
