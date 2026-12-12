import { connect, type Socket } from "node:net";

const HTTPS_PORT = 443;
const CONNECT_TIMEOUT_MS = 30_000;

export interface TunnelTarget {
  host: string;
  port: number;
}

// A CONNECT's target, `host:port` or `[ipv6]:port`; without a port it is HTTPS's.
export function tunnelTargetOf(url: string): TunnelTarget {
  const separator = url.lastIndexOf(":");

  return separator < 0 ? { host: url, port: HTTPS_PORT } : { host: url.slice(0, separator).replace(/^\[|\]$/g, ""), port: Number(url.slice(separator + 1)) };
}

// Joins the client to the target once the target accepts; a target that doesn't answer is a 502 to the client.
export function openTunnel(target: TunnelTarget, client: Socket, head: Buffer, connectTimeoutMs = CONNECT_TIMEOUT_MS): void {
  let established = false;
  const upstream = connect({ host: target.host, port: target.port, timeout: connectTimeoutMs }, () => {
    established = true;
    upstream.setTimeout(0);
    client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
    upstream.write(head);
    upstream.pipe(client);
    client.pipe(upstream);
  });

  upstream.on("timeout", () => upstream.destroy(new Error("timed out")));
  upstream.on("error", (error) => (established ? client.destroy() : refuse(client, error)));
  client.on("error", () => upstream.destroy());
  client.on("close", () => upstream.destroy());
}

// The 502 answers the CONNECT; once the tunnel is open the stream is the client's TLS, so only closing it is honest.
function refuse(client: Socket, error: Error): void {
  client.end(`HTTP/1.1 502 Bad Gateway\r\n\r\n${error.message}\r\n`);
}
