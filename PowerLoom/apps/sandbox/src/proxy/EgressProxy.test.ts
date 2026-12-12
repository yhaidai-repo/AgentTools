import assert from "node:assert/strict";
import { connect, createServer, type AddressInfo, type Server } from "node:net";
import { test } from "node:test";
import { EgressProxy } from "./EgressProxy";
import { fixedAllowlist } from "./requestAllowlist";

function listenOnHttpsPort(): Promise<Server | null> {
  const server = createServer((socket) => socket.pipe(socket));

  return new Promise((resolve) => {
    server.on("error", () => resolve(null));
    server.listen(443, "127.0.0.1", () => resolve(server));
  });
}

function openTunnel(proxyPort: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const socket = connect(proxyPort, "127.0.0.1", () => socket.write("CONNECT 127.0.0.1:443 HTTP/1.1\r\nHost: 127.0.0.1:443\r\n\r\n"));

    socket.once("data", () => resolve());
    socket.on("error", () => undefined);
    socket.on("error", reject);
  });
}

function endsWithin(closing: Promise<void>, ms: number): Promise<boolean> {
  return Promise.race([closing.then(() => true), new Promise<boolean>((resolve) => setTimeout(() => resolve(false), ms))]);
}

test("close ends while a tunnel is still open", async (context) => {
  const target = await listenOnHttpsPort();

  if (!target) {
    context.skip("port 443 on loopback is not available");

    return;
  }

  const proxy = new EgressProxy(fixedAllowlist("127.0.0.1"));

  proxy.listen(0);
  await openTunnel(proxy.address());

  const closed = await endsWithin(proxy.close(), 2_000);

  target.close();
  target.unref();
  assert.equal(closed, true);
});
