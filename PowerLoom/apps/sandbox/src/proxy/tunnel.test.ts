import assert from "node:assert/strict";
import { connect, createServer, type AddressInfo, type Server, type Socket } from "node:net";
import { afterEach, describe, test } from "node:test";
import { openTunnel } from "./tunnel";

const servers: Server[] = [];

afterEach(() => {
  servers.splice(0).forEach((server) => server.close());
});

function listening(onConnection: (socket: Socket) => void): Promise<number> {
  const server = createServer(onConnection);

  servers.push(server);

  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve((server.address() as AddressInfo).port)));
}

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function tunnelThrough(targetPort: number, connectTimeoutMs: number): Promise<Socket> {
  const front = await listening((client) => openTunnel({ host: "127.0.0.1", port: targetPort }, client, Buffer.alloc(0), connectTimeoutMs));

  return connect(front, "127.0.0.1");
}

describe("openTunnel", () => {
  test("an established tunnel is not cut by the connect timeout while it is idle", async () => {
    const target = await listening((socket) => socket.pipe(socket));
    const client = await tunnelThrough(target, 100);
    const received: Buffer[] = [];

    client.on("data", (chunk: Buffer) => received.push(chunk));
    await pause(400);
    client.write("ping");
    await pause(200);
    client.destroy();

    assert.match(Buffer.concat(received).toString("utf8"), /200 Connection Established\r\n\r\nping$/);
  });

  test("an upstream error after the 200 closes the client without writing a 502 into the stream", async () => {
    const target = await listening((socket) => setTimeout(() => socket.resetAndDestroy(), 50));
    const client = await tunnelThrough(target, 5_000);
    const received: Buffer[] = [];

    client.on("data", (chunk: Buffer) => received.push(chunk));
    client.on("error", () => undefined);
    await new Promise<void>((resolve) => client.on("close", () => resolve()));

    assert.doesNotMatch(Buffer.concat(received).toString("utf8"), /502/);
  });

  test("a target that refuses the connection is a 502 to the client", async () => {
    const closed = await listening(() => undefined);

    servers.pop()?.close();
    await pause(50);

    const client = await tunnelThrough(closed, 5_000);
    const received: Buffer[] = [];

    client.on("data", (chunk: Buffer) => received.push(chunk));
    await new Promise<void>((resolve) => client.on("close", () => resolve()));

    assert.match(Buffer.concat(received).toString("utf8"), /^HTTP\/1.1 502 Bad Gateway/);
  });
});
