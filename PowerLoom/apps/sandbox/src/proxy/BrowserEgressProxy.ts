import { createServer, request as httpRequest, type IncomingHttpHeaders, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { Socket } from "node:net";
import { pipeline } from "node:stream";
import { readProxyToken } from "@powerloom/sandbox";
import { OriginAllowlist } from "./OriginAllowlist";
import { passwordOf } from "./requestAllowlist";
import { OpenTunnels } from "./OpenTunnels";
import { openTunnel, tunnelTargetOf, type TunnelTarget } from "./tunnel";

const REALM = "powerloom-browser";
const ASK_FOR_PASS = `HTTP/1.1 407 Proxy Authentication Required\r\nProxy-Authenticate: Basic realm="${REALM}"\r\n\r\n`;
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);
const HOP_HEADERS = new Set(["proxy-authorization", "proxy-connection", "connection", "keep-alive"]);

type Verdict = "ask" | "refuse" | "allow";

// The browser cases' only way out (docs/browser-service.md): each case's Chromium brings a pass signed by the browser
// service with the case's origins. Unlike the restores' proxy it forwards plain HTTP (local apps) and tunnels to any
// port, both only for an allowed origin. Loopback is the user's PC: Docker Desktop forwards host.docker.internal to it,
// so the page keeps `localhost` while the connection goes there. Every request, allowed or refused, is logged.
export class BrowserEgressProxy {
  private readonly server: Server;
  private readonly tunnels = new OpenTunnels();

  constructor(
    private readonly secret: string,
    private readonly loopbackHost: string,
  ) {
    this.server = createServer((request, response) => this.forward(request, response));
    this.server.on("connect", (request: IncomingMessage, client: Socket, head: Buffer) => this.tunnel(request, client, head));
  }

  listen(port: number): void {
    this.server.listen(port);
  }

  address(): number {
    return (this.server.address() as { port: number }).port;
  }

  close(): Promise<void> {
    this.server.closeAllConnections();
    this.tunnels.destroyAll();

    return new Promise((resolve) => this.server.close(() => resolve()));
  }

  private tunnel(request: IncomingMessage, client: Socket, head: Buffer): void {
    this.tunnels.add(client);

    const target = tunnelTargetOf(request.url ?? "");
    const verdict = this.verdictOf(request, (allowlist) => allowlist.allowsTunnel(target.host, target.port));

    this.log(verdict, `${target.host}:${target.port}`, client.remoteAddress);

    if (verdict === "ask") {
      client.end(ASK_FOR_PASS);

      return;
    }

    if (verdict === "refuse") {
      client.end(`HTTP/1.1 403 Forbidden\r\n\r\n${target.host}:${target.port} is not one of the vault's browser origins (Configuration → Agents → Browser)\r\n`);

      return;
    }

    openTunnel(this.connectTargetOf(target), client, head);
  }

  private forward(request: IncomingMessage, response: ServerResponse): void {
    const url = absoluteHttpUrl(request.url ?? "");

    if (!url) {
      response.writeHead(400, { "Content-Type": "text/plain" });
      response.end("Only absolute http:// URLs and CONNECT are served.\n");

      return;
    }

    const target = { host: url.hostname.replace(/^\[|\]$/g, ""), port: Number(url.port || 80) };
    const verdict = this.verdictOf(request, (allowlist) => allowlist.allows("http", target.host, target.port));

    this.log(verdict, url.origin, request.socket.remoteAddress);
    this.answer(verdict, request, response, url, target);
  }

  private answer(verdict: Verdict, request: IncomingMessage, response: ServerResponse, url: URL, target: TunnelTarget): void {
    if (verdict === "ask") {
      response.writeHead(407, { "Proxy-Authenticate": `Basic realm="${REALM}"` });
      response.end();

      return;
    }

    if (verdict === "refuse") {
      response.writeHead(403, { "Content-Type": "text/plain" });
      response.end(`${url.origin} is not one of the vault's browser origins (Configuration → Agents → Browser)\n`);

      return;
    }

    this.send(request, response, url, this.connectTargetOf(target));
  }

  private send(request: IncomingMessage, response: ServerResponse, url: URL, target: TunnelTarget): void {
    const upstream = httpRequest({ host: target.host, port: target.port, method: request.method, path: `${url.pathname}${url.search}`, headers: forwardedHeaders(request.headers) }, (answer) => {
      response.writeHead(answer.statusCode ?? 502, answer.headers);
      pipeline(answer, response, ignoreAborted);
    });

    upstream.on("error", (error) => badGateway(response, error));
    pipeline(request, upstream, ignoreAborted);
  }

  private verdictOf(request: IncomingMessage, allows: (allowlist: OriginAllowlist) => boolean): Verdict {
    const origins = readProxyToken(this.secret, passwordOf(request.headers["proxy-authorization"]));

    if (!origins) {
      return "ask";
    }

    return allows(new OriginAllowlist(origins)) ? "allow" : "refuse";
  }

  private connectTargetOf(target: TunnelTarget): TunnelTarget {
    return LOOPBACK_HOSTS.has(target.host.toLowerCase()) ? { host: this.loopbackHost, port: target.port } : target;
  }

  private log(verdict: Verdict, target: string, from: string | undefined): void {
    const action = { ask: "asked for a pass to", refuse: "refused", allow: "allowed" }[verdict];

    console.log(`${action} ${target} for ${from ?? "unknown"}`);
  }
}

function absoluteHttpUrl(text: string): URL | null {
  try {
    const url = new URL(text);

    return url.protocol === "http:" ? url : null;
  } catch {
    return null;
  }
}

// The pass is the proxy's, never the app's; hop-by-hop headers end here.
function forwardedHeaders(headers: IncomingHttpHeaders): IncomingHttpHeaders {
  return Object.fromEntries(Object.entries(headers).filter(([name]) => !HOP_HEADERS.has(name)));
}

// pipeline has already destroyed both ends of a broken pair; the error itself needs no further answer.
function ignoreAborted(): void {}

function badGateway(response: ServerResponse, error: Error): void {
  if (response.headersSent) {
    response.destroy(error);

    return;
  }

  response.writeHead(502, { "Content-Type": "text/plain" });
  response.end(`${error.message}\n`);
}
