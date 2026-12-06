import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { it } from "node:test";
import { HttpRequestWatch } from "./HttpRequestWatch";

async function listening(server: Server): Promise<string> {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));

  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

async function closed(server: Server): Promise<void> {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
}

it("times every request of a plain node:http server and counts the calls in progress", async () => {
  const finished: number[] = [];
  const started: number[] = [];
  const watch = new HttpRequestWatch({ started: (open) => started.push(open), finished: (milliseconds) => finished.push(milliseconds) });
  const server = createServer((_request, response) => setTimeout(() => response.end("ok"), 30));
  const url = await listening(server);

  watch.start();

  try {
    await Promise.all([fetch(url).then((response) => response.text()), fetch(url).then((response) => response.text())]);
    await new Promise((resolve) => setImmediate(resolve));

    assert.equal(finished.length, 2);
    assert.ok(finished.every((milliseconds) => milliseconds >= 25));
    assert.equal(Math.max(...started), 2);
    assert.equal(watch.openCalls(), 0);
  } finally {
    watch.stop();
    await closed(server);
  }
});

it("leaves out a GET that asks for an event stream, but not a POST answered with one", async () => {
  const finished: string[] = [];
  const watch = new HttpRequestWatch({ started: () => {}, finished: () => finished.push("request") });
  const server = createServer((request, response) => {
    response.writeHead(200, { "content-type": "text/event-stream" });
    response.write("data: hello\n\n");

    if (request.method === "POST") {
      response.end();
    }
  });
  const url = await listening(server);

  watch.start();

  try {
    const stream = (await fetch(url, { headers: { accept: "text/event-stream" } })).body!.getReader();
    await stream.read();

    assert.equal(watch.openCalls(), 0);

    await (await fetch(url, { method: "POST", headers: { accept: "application/json, text/event-stream" } })).text();
    await stream.cancel();
    await new Promise((resolve) => setTimeout(resolve, 20));

    assert.deepEqual(finished, ["request"]);
  } finally {
    watch.stop();
    await closed(server);
  }
});

it("stops counting once stopped", async () => {
  const finished: number[] = [];
  const watch = new HttpRequestWatch({ started: () => {}, finished: (milliseconds) => finished.push(milliseconds) });
  const server = createServer((_request, response) => response.end("ok"));
  const url = await listening(server);

  watch.start();
  watch.stop();

  try {
    await (await fetch(url)).text();

    assert.deepEqual(finished, []);
  } finally {
    await closed(server);
  }
});
