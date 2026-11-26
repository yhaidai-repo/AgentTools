import type { IncomingMessage, ServerResponse } from "node:http";
import { proxyTokenOf } from "@powerloom/sandbox";
import type { CaseRegistry } from "../cases/CaseRegistry";
import { readImage } from "../files/readImage";
import { deleteOwner, listOwners } from "../files/recordings";
import type { BrowserConfig } from "../models/BrowserConfig";
import type { Outcome } from "../models/Outcome";
import { sendHttpRequest, type ProxyRoute } from "../outbound/sendHttpRequest";
import { readJson, sendJson, sendProblem } from "./httpIo";
import { forwardToMcp } from "./mcpProxy";
import { httpRequestInput, openCaseRequest, typeRequest } from "./requestBodies";

const HTTP_PASS_LIFETIME_MS = 5 * 60_000;

type Route = (request: IncomingMessage, response: ServerResponse, parts: string[], url: URL) => Promise<void>;

// The service's routes: /cases (the lifecycle and each case's MCP), /image, /artifacts (PowerLoom's cleanup) and
// /http-request. The first path part picks the area, the method and the rest pick the action.
export class BrowserRoutes {
  private readonly routes: Record<string, Route>;

  constructor(
    private readonly registry: CaseRegistry,
    private readonly config: BrowserConfig,
  ) {
    this.routes = {
      "POST /cases": async (request, response) => this.answer(response, await this.registry.open(openCaseRequest(await readJson(request))), 201),
      "GET /cases": async (_request, response) => sendJson(response, 200, this.registry.list()),
      "GET /cases/*": async (_request, response, parts) => this.answer(response, this.registry.status(parts[1])),
      "DELETE /cases/*": async (_request, response, parts, url) => this.answer(response, await this.registry.close(parts[1], url.searchParams.get("screenshots") !== "drop")),
      "POST /cases/*/type": async (request, response, parts) => this.answer(response, await this.registry.type(parts[1], typeRequest(await readJson(request)))),
      "GET /image": async (_request, response, _parts, url) => this.answer(response, await readImage(this.config.recordingsRoot, param(url, "owner"), param(url, "caseName"), param(url, "file"))),
      "GET /artifacts/owners": async (_request, response) => sendJson(response, 200, await listOwners(this.config.recordingsRoot)),
      "DELETE /artifacts/*": async (_request, response, parts, url) => this.deleteArtifacts(response, parts[1], url.searchParams.get("dryRun") === "true"),
      "POST /http-request": async (request, response) => this.httpRequest(request, response),
    };
  }

  async handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const url = new URL(request.url ?? "/", "http://browser");
    const parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);

    if (parts[0] === "cases" && parts[2] === "mcp") {
      return this.proxy(request, response, parts[1], url.search);
    }

    const method = request.method ?? "GET";
    const route = this.routes[`${method} /${parts.join("/")}`] ?? this.routes[wildcardKey(method, parts)];

    if (!route) {
      return sendProblem(response, 404, `No route ${request.method} ${url.pathname}`);
    }

    return route(request, response, parts, url);
  }

  private async proxy(request: IncomingMessage, response: ServerResponse, owner: string, query: string): Promise<void> {
    const open = this.registry.caseFor(owner);

    if (!open) {
      return sendProblem(response, 404, `${owner} has no browser case open (browser_open opens one).`);
    }

    await forwardToMcp(request, response, open.port, query, (id) => (open.session.sessionId = id));
  }

  private async deleteArtifacts(response: ServerResponse, owner: string, dryRun: boolean): Promise<void> {
    if (this.registry.isOpen(owner)) {
      return sendProblem(response, 409, `${owner} has a browser case open; close it first.`);
    }

    this.answer(response, await deleteOwner(this.config.recordingsRoot, owner, dryRun));
  }

  private async httpRequest(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const input = httpRequestInput(await readJson(request));
    const pass = proxyTokenOf(this.config.proxySecret, input.allowedOrigins, new Date(Date.now() + HTTP_PASS_LIFETIME_MS));
    const route: ProxyRoute = { url: new URL(this.config.proxyUrl), authorization: `Basic ${Buffer.from(`case:${pass}`).toString("base64")}` };

    this.answer(response, await sendHttpRequest(input, route));
  }

  private answer<T>(response: ServerResponse, outcome: Outcome<T>, status = 200): void {
    if (!outcome.ok) {
      return sendProblem(response, outcome.status, outcome.reason);
    }

    sendJson(response, status, outcome.value);
  }
}

// `/cases/run-7/type` is "POST /cases/*/type": a second part no exact route has is a name.
function wildcardKey(method: string, parts: string[]): string {
  return `${method} /${parts.map((part, index) => (index === 1 ? "*" : part)).join("/")}`;
}

function param(url: URL, name: string): string {
  return url.searchParams.get(name) ?? "";
}
