import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { Socket } from "node:net";
import type { RequestAllowlist } from "./requestAllowlist";
import { OpenTunnels } from "./OpenTunnels";
import { openTunnel, tunnelTargetOf } from "./tunnel";

const HTTPS_PORT = 443;
// A client sends its pass only after the proxy asks (.NET's HttpClient does).
const ASK_FOR_PASS = "HTTP/1.1 407 Proxy Authentication Required\r\nProxy-Authenticate: Basic realm=\"powerloom-sandbox\"\r\n\r\n";

// The restore containers' only way out (design agent-sandbox, phase 3): HTTPS tunnels (CONNECT) to allowed hosts on
// port 443, nothing else. It sees host names only, never the traffic, so a feed's token passes through it encrypted.
// Every tunnel, allowed or refused, is logged with the client's address. Which hosts a tunnel may reach comes from the
// request (a restore's signed pass) or from one fixed list.
export class EgressProxy {
  private readonly server: Server;
  private readonly tunnels = new OpenTunnels();

  constructor(private readonly allowlistOf: RequestAllowlist) {
    this.server = createServer((request, response) => refusePlainHttp(request, response));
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

    const { host, port } = tunnelTargetOf(request.url ?? "");
    const from = client.remoteAddress ?? "unknown";
    const allowlist = this.allowlistOf(request);

    if (!allowlist) {
      console.log(`asked ${from} for a pass to ${host}:${port}`);
      client.end(ASK_FOR_PASS);

      return;
    }

    if (port !== HTTPS_PORT || !allowlist.allows(host)) {
      console.log(`refused ${host}:${port} for ${from}`);
      client.end(`HTTP/1.1 403 Forbidden\r\n\r\n${host}:${port} is not one of the vault's package hosts (Configuration → Agents → Sandbox)\r\n`);

      return;
    }

    console.log(`tunnel ${host}:${port} for ${from}`);
    openTunnel({ host, port }, client, head);
  }
}

// Plain HTTP would let the proxy see (and the client send) a token in the clear: only tunnels are served.
function refusePlainHttp(request: IncomingMessage, response: ServerResponse): void {
  console.log(`refused plain HTTP ${request.method} ${request.url} for ${request.socket.remoteAddress ?? "unknown"}`);
  response.writeHead(403, { "Content-Type": "text/plain" });
  response.end("Only HTTPS (CONNECT) to an allowed package host is served.\n");
}
