import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { isInitializeRequest } from "@modelcontextprotocol/sdk/types.js";
import { azureTokenAnswer } from "@powerloom/agents";
import type { AzureUserLogin } from "@powerloom/azure";
import type { ChatSessions } from "./ChatSessions";
import type { ChatSession } from "./models/ChatSession";
import { vaultLintAnswer } from "./vaultLintAnswer";

const SESSION_HEADER = "mcp-session-id";
// The vault the session works in (decision MCPQ-005, 2026-10-23): the chat's .mcp.json sends it; the first vault otherwise.
const VAULT_HEADER = "x-powerloom-vault";

interface McpHttpOptions {
  token: string;
  sessions: ChatSessions;
  azureLogin: AzureUserLogin;
  /** The secret only this host's `az` shims send to `/azure/token`. */
  azureTokenSecret: string;
  /** The vaults' names, the first being the default. */
  vaults: () => Promise<string[]>;
  /** Where the vaults' folders are mounted, for `/vault/lint`. */
  vaultsRoot: string;
}

// The MCP server's port (decision MCPQ-001, 2026-10-23): streamable HTTP at `/mcp`, loopback only through compose, a
// bearer token from .env for every call. `GET /azure/token` serves the `az` shim of the sessions' Azure MCP servers,
// which sends this start's own secret instead (the port is on the PC's loopback, where any process could ask),
// `POST /vault/lint` the vault's lint hooks on the PC (read only; they send the token and vault of its .mcp.json),
// `GET /health` compose's health check.
export class McpHttpServer {
  private readonly server: Server;

  constructor(private readonly options: McpHttpOptions) {
    this.server = createServer((request, response) => void this.handle(request, response));
  }

  listen(port: number): void {
    this.server.listen(port);
  }

  close(): Promise<void> {
    return new Promise((resolve) => this.server.close(() => resolve()));
  }

  private async handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const url = new URL(request.url ?? "/", "http://mcp");

    try {
      await this.route(request, response, url);
    } catch (error) {
      console.error(`${request.method} ${url.pathname} failed:`, error);
      answerIfOpen(response, 500, { error: "internal error" });
    }
  }

  private async route(request: IncomingMessage, response: ServerResponse, url: URL): Promise<void> {
    if (request.method === "GET" && url.pathname === "/health") {
      answer(response, 200, { ok: true, sessions: this.options.sessions.count });

      return;
    }

    if (request.method === "GET" && url.pathname === "/azure/token") {
      const { status, body } = await azureTokenAnswer(this.options.azureLogin, url, request.headers.authorization, this.options.azureTokenSecret);

      answer(response, status, body);

      return;
    }

    if (request.method === "POST" && url.pathname === "/vault/lint") {
      await this.lint(request, response);

      return;
    }

    if (url.pathname === "/mcp") {
      await this.mcp(request, response);

      return;
    }

    answer(response, 404, { error: "not found" });
  }

  private async mcp(request: IncomingMessage, response: ServerResponse): Promise<void> {
    if (!this.authorized(request)) {
      answer(response, 401, { error: "a bearer token is required (MCP_TOKEN)" });

      return;
    }

    if (request.method === "POST") {
      await this.post(request, response);

      return;
    }

    const session = this.sessionOf(request);

    if (!session) {
      answer(response, 404, { error: "no such session; initialize first" });

      return;
    }

    await session.transport.handleRequest(request, response);
  }

  private async lint(request: IncomingMessage, response: ServerResponse): Promise<void> {
    if (!this.authorized(request)) {
      answer(response, 401, { error: "a bearer token is required (MCP_TOKEN)" });

      return;
    }

    // No default vault here: the note must be compared with its own vault.
    const vault = request.headers[VAULT_HEADER] ? await this.vaultOf(request) : null;

    if (!vault) {
      answer(response, 400, { error: `unknown vault in ${VAULT_HEADER}` });

      return;
    }

    const { status, body } = await vaultLintAnswer(this.options.vaultsRoot, vault, await readBody(request));

    answer(response, status, body);
  }

  // A POST carries a session's message, or the initialize request that opens one.
  private async post(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const body = await readBody(request);
    const session = this.sessionOf(request);

    if (session) {
      await session.transport.handleRequest(request, response, body);

      return;
    }

    // The spec answers 404 for a session id the server no longer knows (after a restart), so the client initializes again.
    if (hasSessionHeader(request)) {
      answer(response, 404, { error: "no such session; send an initialize request first" });

      return;
    }

    if (!isInitializeRequest(body)) {
      answer(response, 400, { error: "no session; send an initialize request first" });

      return;
    }

    // The transport requires these headers. Check before starting vault readers/child processes.
    const accept = request.headers.accept;
    if (!accept?.includes("application/json") || !accept.includes("text/event-stream")) {
      answer(response, 406, { error: "client must accept application/json and text/event-stream" });
      return;
    }
    if (request.headers["content-type"]?.split(";", 1)[0].trim().toLowerCase() !== "application/json") {
      answer(response, 415, { error: "Content-Type must be application/json" });
      return;
    }

    const vault = await this.vaultOf(request);

    if (!vault) {
      answer(response, 400, { error: `unknown vault in ${VAULT_HEADER}` });

      return;
    }

    let opened: ChatSession | undefined;
    let disconnected = response.destroyed;
    let completed!: () => void;
    const completion = new Promise<void>((resolve) => { completed = resolve; });
    const onFinish = () => completed();
    const onClose = () => {
      if (!response.writableFinished) {
        disconnected = true;
        if (opened) void this.options.sessions.close(opened);
      }
      completed();
    };
    response.on("close", onClose);
    response.on("finish", onFinish);
    let accepted = false;
    try {
      if (disconnected) return;
      opened = await this.options.sessions.open(vault, clientNameOf(body));
      if (disconnected || response.destroyed) return;
      await opened.transport.handleRequest(request, response, body);
      // The Node transport can return while its response is still streaming. Initialization owns
      // the disconnect handler until the response is delivered, not just until handleRequest returns.
      await completion;
      accepted = !disconnected && response.statusCode < 400 && this.options.sessions.get(opened.id) === opened;
    } finally {
      response.off("close", onClose);
      response.off("finish", onFinish);
      if (opened && !accepted) await this.options.sessions.close(opened);
    }
  }

  private authorized(request: IncomingMessage): boolean {
    return request.headers.authorization === `Bearer ${this.options.token}`;
  }

  private sessionOf(request: IncomingMessage): ChatSession | undefined {
    const id = request.headers[SESSION_HEADER];

    return typeof id === "string" ? this.options.sessions.get(id) : undefined;
  }

  private async vaultOf(request: IncomingMessage): Promise<string | null> {
    const wanted = request.headers[VAULT_HEADER];
    const vaults = await this.options.vaults();

    if (typeof wanted !== "string" || wanted.length === 0) {
      return vaults[0] ?? null;
    }

    return vaults.includes(wanted) ? wanted : null;
  }
}

function hasSessionHeader(request: IncomingMessage): boolean {
  return request.headers[SESSION_HEADER] !== undefined;
}

function clientNameOf(body: unknown): string {
  const name = (body as { params?: { clientInfo?: { name?: unknown } } }).params?.clientInfo?.name;

  return typeof name === "string" && name.length > 0 ? name : "unknown";
}

// The request's JSON body; null when it isn't JSON.
async function readBody(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];

  for await (const chunk of request) {
    chunks.push(chunk as Buffer);
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return null;
  }
}

function answer(response: ServerResponse, status: number, body: object): void {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
}

function answerIfOpen(response: ServerResponse, status: number, body: object): void {
  if (!response.headersSent) {
    answer(response, status, body);
  }
}
