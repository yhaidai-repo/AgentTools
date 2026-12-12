import type { IncomingMessage, ServerResponse } from "node:http";
import { FEED_CREDENTIALS_HEADER, PACKAGE_ADDITIONS_HEADER, PACKAGE_HOSTS_HEADER } from "@powerloom/sandbox";
import { BadRequest } from "./BadRequest";
import type { SandboxRegistry } from "../docker/SandboxRegistry";
import type { Sandbox } from "../docker/Sandbox";
import type { Outcome } from "../models/Outcome";
import type { RestoreOptions } from "../models/RestoreOptions";
import type { MongoLocalRoutes } from "../mongolocal/MongoLocalRoutes";
import type { SqlLocalRoutes } from "../sqllocal/SqlLocalRoutes";
import { readJson, sendJson, sendProblem } from "./httpIo";
import { backgroundRequest, commandRequest, editRequest, feedCredentialsOf, openRequest, packageAdditionsOf, packageHostsOf, patchText, readFileRequest, sessionStartRequest, stdinRequest, writeFileRequest } from "./requestBodies";

const DEFAULT_EXPORT_BYTES = 256 * 1024 * 1024;

// `gone` aborts when the caller's connection closes before the answer is sent.
type SandboxAction = (sandbox: Sandbox, request: IncomingMessage, parts: string[], url: URL, gone: AbortSignal) => Promise<Outcome<unknown>>;

// The routes under /sandboxes/{id}: the second path part names the action, the rest is its own.
const SANDBOX_ACTIONS: Record<string, Record<string, SandboxAction>> = {
  DELETE: {
    // A running command's call, by the name the caller gave it: its process group is killed.
    commands: async (sandbox, _request, parts) => ({ ok: true, value: { stopped: await sandbox.commands.cancel(parts[3] ?? "") } }),
    background: async (sandbox, _request, parts) => sandbox.commands.stopBackground(parts[3] ?? ""),
  },
  GET: {
    // A restore answers only at its end (its PUT); this reads what it does meanwhile.
    restore: async (sandbox, _request, parts) => sandbox.packages.progress(parts[3] ?? ""),
  },
  PUT: {
    copies: async (sandbox, request, parts) => sandbox.copies.copy(parts[3] ?? "", request),
    repos: async (sandbox, request, parts, url) => sandbox.repos.import(parts[3] ?? "", request, url.searchParams.get("message") || "base"),
    files: async (sandbox, request) => sandbox.files.writeFile(writeFileRequest(await readJson(request))),
    restore: async (sandbox, request, parts, url, gone) => sandbox.packages.restore(sandbox.info, { repo: parts[3] ?? "", target: url.searchParams.get("target") ?? "", siblings: siblingsOf(url) }, request, restoreOptions(request), AbortSignal.any([sandbox.signal, gone])),
  },
  POST: {
    commands: async (sandbox, request) => sandbox.commands.run(commandRequest(await readJson(request))),
    background: async (sandbox, request) => sandbox.commands.startBackground(backgroundRequest(await readJson(request))),
    sessions: async (sandbox, request, parts) => parts.length > 3 ? sandbox.commands.writeStdin(parts[3], stdinRequest(await readJson(request))) : sandbox.commands.startSession(sessionStartRequest(await readJson(request))),
    patch: async (sandbox, request) => sandbox.files.applyPatch(patchText(await readJson(request))),
    edit: async (sandbox, request) => sandbox.files.edit(editRequest(await readJson(request))),
    read: async (sandbox, request) => sandbox.files.read(readFileRequest(await readJson(request))),
  },
};

export class SandboxRoutes {
  constructor(
    private readonly registry: SandboxRegistry,
    private readonly sqlLocal: SqlLocalRoutes,
    private readonly mongoLocal: MongoLocalRoutes,
  ) {}

  async handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const url = new URL(request.url ?? "/", "http://sandbox");
    const parts = pathPartsOf(url);

    if (parts[0] === "sql-local") {
      return this.sqlLocal.handle(request, response, parts, url);
    }

    if (parts[0] === "mongo-local") {
      return this.mongoLocal.handle(request, response, parts, url);
    }

    if (parts[0] !== "sandboxes") {
      return sendProblem(response, 404, `No route ${request.method} ${url.pathname}`);
    }

    if (parts.length === 1) {
      return this.collection(request, response, url);
    }

    return this.member(request, response, parts, url);
  }

  private async collection(request: IncomingMessage, response: ServerResponse, url: URL): Promise<void> {
    if (request.method === "POST") {
      const opened = await this.registry.open(openRequest(await readJson(request)));

      return opened.ok ? sendJson(response, 201, opened.value.info) : sendProblem(response, 422, opened.reason);
    }

    if (request.method === "GET") {
      return sendJson(response, 200, this.registry.list(url.searchParams.get("ownerPrefix") ?? ""));
    }

    if (request.method === "DELETE") {
      return sendJson(response, 200, { owners: await this.registry.removeWhere(ownerFilter(url)) });
    }

    return sendProblem(response, 404, `No route ${request.method} /sandboxes`);
  }

  private async member(request: IncomingMessage, response: ServerResponse, parts: string[], url: URL): Promise<void> {
    const sandbox = this.registry.find(parts[1]);

    if (!sandbox.ok) {
      return sendProblem(response, 404, sandbox.reason);
    }

    if (request.method === "DELETE" && parts.length === 2) {
      const removed = await this.registry.removeSandbox(sandbox.value);

      return removed.ok ? sendJson(response, 200, { owners: [removed.value] }) : sendProblem(response, 500, removed.reason);
    }

    if (request.method === "GET" && parts[2] === "export") {
      return this.export(sandbox.value, response, url);
    }

    const action = SANDBOX_ACTIONS[request.method ?? ""]?.[parts[2] ?? ""];

    if (!action) {
      return sendProblem(response, 404, `No route ${request.method} ${url.pathname}`);
    }

    return sendOutcome(response, await action(sandbox.value, request, parts, url, connectionLost(response)));
  }

  private export(sandbox: Sandbox, response: ServerResponse, url: URL): Promise<void> {
    return exportFile(sandbox, response, url);
  }
}

// The request's own 'close' comes once its body is read, so the lost connection is the response's: closed before it was finished.
function connectionLost(response: ServerResponse): AbortSignal {
  const lost = new AbortController();

  response.once("close", () => {
    if (!response.writableFinished) {
      lost.abort();
    }
  });

  return lost.signal;
}

// GET /sandboxes/{id}/export?path=…&maxBytes=…: a file of the sandbox's output folder, streamed.
async function exportFile(sandbox: Sandbox, response: ServerResponse, url: URL): Promise<void> {
  const maxBytes = Number(url.searchParams.get("maxBytes"));
  const size = await sandbox.exports.sizeOf(url.searchParams.get("path") ?? "", Number.isFinite(maxBytes) && maxBytes > 0 ? maxBytes : DEFAULT_EXPORT_BYTES);

  if (!size.ok) {
    return sendProblem(response, 422, size.reason);
  }

  response.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Length": String(size.value) });
  await sandbox.exports.stream(url.searchParams.get("path") ?? "", size.value, response);
  response.end();
}

// DELETE /sandboxes takes ?owner= (one run's) or ?ownerPrefix= (every run's); without either it removes nothing.
function ownerFilter(url: URL): (sandbox: Sandbox) => boolean {
  const owner = url.searchParams.get("owner");
  const prefix = url.searchParams.get("ownerPrefix");

  if (owner) {
    return (sandbox) => sandbox.info.owner === owner;
  }

  return prefix ? (sandbox) => sandbox.info.owner.startsWith(prefix) : () => false;
}

// The sibling repos a restore's tar carries next to the repo: comma-separated names; none when the query leaves it out.
function siblingsOf(url: URL): string[] {
  return (url.searchParams.get("siblings") ?? "").split(",").filter((name) => name.length > 0);
}

// A restore's feed sign-ins, package hosts and package additions; each empty when its header isn't sent.
function restoreOptions(request: IncomingMessage): RestoreOptions {
  return {
    credentials: headerJson(request, FEED_CREDENTIALS_HEADER, feedCredentialsOf, []),
    hosts: headerJson(request, PACKAGE_HOSTS_HEADER, packageHostsOf, []),
    additions: headerJson(request, PACKAGE_ADDITIONS_HEADER, packageAdditionsOf, []),
  };
}

// A restore's header holding base64 JSON, checked by `read`; `none` when it isn't sent.
function headerJson<T>(request: IncomingMessage, name: string, read: (value: unknown) => T, none: T): T {
  const header = request.headers[name];

  if (typeof header !== "string" || header.length === 0) {
    return none;
  }

  return read(parsedHeader(header, name));
}

function parsedHeader(header: string, name: string): unknown {
  try {
    return JSON.parse(Buffer.from(header, "base64").toString("utf8"));
  } catch {
    throw new BadRequest(`The ${name} header is not base64 JSON`);
  }
}

function pathPartsOf(url: URL): string[] {
  try {
    return url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  } catch {
    throw new BadRequest("The path has a malformed percent escape");
  }
}

function sendOutcome(response: ServerResponse, outcome: Outcome<unknown>): void {
  if (outcome.ok) {
    sendJson(response, 200, outcome.value);
  } else {
    sendProblem(response, 422, outcome.reason);
  }
}
