import assert from "node:assert/strict";
import { createServer, request, type IncomingMessage, type Server } from "node:http";
import { connect } from "node:net";
import { after, before, describe, test } from "node:test";
import { proxyTokenOf } from "@powerloom/sandbox";
import { BrowserEgressProxy } from "./BrowserEgressProxy";

const SECRET = "secret";

interface Answer {
  status: number;
  body: string;
}

// The app on the "PC": the proxy maps localhost to 127.0.0.1 here as it maps it to host.docker.internal in compose.
let app: Server;
let appPort: number;
let hangingRequest: IncomingMessage | null = null;
let proxy: BrowserEgressProxy;

before(async () => {
  app = createServer((incoming, response) => {
    if (incoming.url === "/hang") {
      hangingRequest = incoming;

      return;
    }

    if (incoming.url === "/cut") {
      response.writeHead(200, { "Content-Length": "100" });
      response.write("partial");
      setTimeout(() => response.socket?.resetAndDestroy(), 50);

      return;
    }

    response.end(`app saw ${incoming.headers.host} ${incoming.url} auth=${incoming.headers["proxy-authorization"] ?? "none"}`);
  });
  await new Promise<void>((resolve) => app.listen(0, "127.0.0.1", resolve));
  appPort = (app.address() as { port: number }).port;
  proxy = new BrowserEgressProxy(SECRET, "127.0.0.1");
  proxy.listen(0);
});

after(async () => {
  await proxy.close();
  app.closeAllConnections();
  await new Promise<void>((resolve) => app.close(() => resolve()));
});

function passFor(origins: string[]): string {
  return `Basic ${Buffer.from(`case:${proxyTokenOf(SECRET, origins, new Date(Date.now() + 60_000))}`).toString("base64")}`;
}

function get(url: string, authorization: string | null): Promise<Answer> {
  const host = { Host: new URL(url).host };
  const headers = authorization ? { ...host, "Proxy-Authorization": authorization } : host;

  return new Promise((resolve, reject) => {
    const sent = request({ host: "127.0.0.1", port: proxy.address(), path: url, headers }, (answer) => {
      const chunks: Buffer[] = [];

      answer.on("data", (chunk: Buffer) => chunks.push(chunk));
      answer.on("error", reject);
      answer.on("end", () => resolve({ status: answer.statusCode ?? 0, body: Buffer.concat(chunks).toString("utf8") }));
    });

    sent.on("error", reject);
    sent.end();
  });
}

function connectLine(target: string, authorization: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = connect(proxy.address(), "127.0.0.1", () => socket.write(`CONNECT ${target} HTTP/1.1\r\nHost: ${target}\r\nProxy-Authorization: ${authorization}\r\n\r\n`));

    socket.once("data", (chunk: Buffer) => {
      resolve(chunk.toString("utf8").split("\r\n")[0]);
      socket.destroy();
    });
    socket.on("error", reject);
  });
}

describe("BrowserEgressProxy", () => {
  test("forwards plain HTTP to an allowed localhost origin at the loopback host, without the pass", async () => {
    const answer = await get(`http://localhost:${appPort}/page?x=1`, passFor([`http://localhost:${appPort}`]));

    assert.equal(answer.status, 200);
    assert.equal(answer.body, `app saw localhost:${appPort} /page?x=1 auth=none`);
  });

  test("asks for a pass, then refuses an origin the pass doesn't list", async () => {
    assert.equal((await get(`http://localhost:${appPort}/`, null)).status, 407);
    assert.equal((await get(`http://localhost:${appPort}/`, passFor(["http://localhost:1"]))).status, 403);
    assert.equal((await get(`http://localhost:${appPort}/`, passFor([`https://localhost:${appPort}`]))).status, 403);
  });

  test("a pass signed with another secret opens nothing", async () => {
    const forged = `Basic ${Buffer.from(`case:${proxyTokenOf("other", [`http://localhost:${appPort}`], new Date(Date.now() + 60_000))}`).toString("base64")}`;

    assert.equal((await get(`http://localhost:${appPort}/`, forged)).status, 407);
  });

  test("tunnels to an allowed origin's port and refuses the others", async () => {
    assert.equal(await connectLine(`localhost:${appPort}`, passFor([`https://localhost:${appPort}`])), "HTTP/1.1 200 Connection Established");
    assert.equal(await connectLine(`localhost:${appPort}`, passFor(["https://localhost:1"])), "HTTP/1.1 403 Forbidden");
  });

  test("a client that gives up mid-request ends the request to the app too", async () => {
    const sent = request({ host: "127.0.0.1", port: proxy.address(), method: "POST", path: `http://localhost:${appPort}/hang`, headers: { Host: `localhost:${appPort}`, "Proxy-Authorization": passFor([`http://localhost:${appPort}`]), "Content-Length": "1000" } });

    sent.on("error", () => undefined);
    sent.write("start");
    await until(() => hangingRequest !== null);

    const closed = new Promise<void>((resolve) => hangingRequest?.on("close", () => resolve()));

    sent.destroy();

    assert.equal(await endsWithin(closed, 2_000), true);
  });

  test("an app that drops the connection mid-answer does not take the proxy down", async () => {
    const answer = get(`http://localhost:${appPort}/cut`, passFor([`http://localhost:${appPort}`]));

    assert.equal(await endsWithin(answer.then(() => undefined, () => undefined), 2_000), true);
    assert.equal((await get(`http://localhost:${appPort}/page`, passFor([`http://localhost:${appPort}`]))).status, 200);
  });
});

async function until(condition: () => boolean): Promise<void> {
  for (let waited = 0; !condition() && waited < 2_000; waited += 10) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

function endsWithin(closing: Promise<void>, ms: number): Promise<boolean> {
  return Promise.race([closing.then(() => true), new Promise<boolean>((resolve) => setTimeout(() => resolve(false), ms))]);
}
