import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { readProxyToken } from "@powerloom/sandbox";
import { CaseRegistry } from "../cases/CaseRegistry";
import type { BrowserConfig } from "../models/BrowserConfig";
import { fakeMcps, SECRET, testConfig } from "../testing/fakeMcp";
import { BrowserHttpServer } from "./BrowserHttpServer";
import { BrowserRoutes } from "./BrowserRoutes";

const PNG = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.alloc(24)]);

let server: BrowserHttpServer;
let proxy: Server;
let config: BrowserConfig;
let base: string;

// A stand-in for the egress proxy: answers a forwarded request with what it saw, the pass's origins among it.
before(async () => {
  proxy = createServer((request, response) => {
    const password = Buffer.from((request.headers["proxy-authorization"] ?? "").slice("Basic ".length), "base64").toString("utf8").split(":")[1] ?? "";

    response.writeHead(200, { "Content-Type": "text/plain", "X-Other": "dropped" });
    response.end(`${request.method} ${request.url} origins=${readProxyToken(SECRET, password)?.join(",")} key=s3cr3t-key`);
  });
  await new Promise<void>((resolve) => proxy.listen(0, "127.0.0.1", resolve));
  config = { ...testConfig(47_951), proxyUrl: `http://127.0.0.1:${(proxy.address() as { port: number }).port}` };
  server = new BrowserHttpServer(new BrowserRoutes(new CaseRegistry(config, fakeMcps().start), config), "t");
  server.listen(0);
  base = `http://127.0.0.1:${server.address()}`;
});

after(async () => {
  await server.close();
  proxy.closeAllConnections();
  await new Promise<void>((resolve) => proxy.close(() => resolve()));
});

function call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Response> {
  return fetch(`${base}${path}`, { method, headers: { Authorization: "Bearer t", "Content-Type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
}

describe("BrowserRoutes", () => {
  test("refuses a call without the token, answers health without one", async () => {
    assert.equal((await fetch(`${base}/cases`)).status, 401);
    assert.equal((await fetch(`${base}/health`)).status, 200);
  });

  test("a case's MCP is proxied, and its session id is kept for the service's own calls", async () => {
    assert.equal((await call("POST", "/cases", { owner: "powerloom-run-7", case: "login", runId: 7, allowedOrigins: ["http://localhost:5000"] })).status, 201);

    const answer = await call("POST", "/cases/powerloom-run-7/mcp", { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "browser_snapshot", arguments: {} } }, { Accept: "application/json, text/event-stream" });

    assert.equal(answer.headers.get("mcp-session-id"), "session-1");
    assert.match(await answer.text(), /did browser_snapshot/);
    assert.equal(((await (await call("GET", "/cases/powerloom-run-7")).json()) as { mcpSessionKnown: boolean }).mcpSessionKnown, true);
    assert.equal((await call("DELETE", "/artifacts/powerloom-run-7")).status, 409);
    assert.equal((await call("DELETE", "/cases/powerloom-run-7")).status, 200);
    assert.equal((await call("POST", "/cases/powerloom-run-7/mcp", {})).status, 404);
  });

  test("an open with a path for a name is refused", async () => {
    assert.equal((await call("POST", "/cases", { owner: "../x", case: "login" })).status, 400);
  });

  test("images are served by name only, PNGs only", async () => {
    await mkdir(join(config.recordingsRoot, "powerloom-run-9", "guide"), { recursive: true });
    await writeFile(join(config.recordingsRoot, "powerloom-run-9", "guide", "step-1.png"), PNG);

    const image = (await (await call("GET", "/image?owner=powerloom-run-9&caseName=guide&file=step-1.png")).json()) as { base64: string };

    assert.equal(image.base64, PNG.toString("base64"));
    assert.equal((await call("GET", "/image?owner=powerloom-run-9&caseName=guide&file=../x.png")).status, 400);
  });

  test("recordings are listed per owner and deleted, a dry run only measures", async () => {
    await mkdir(join(config.recordingsRoot, "powerloom-run-10", "c"), { recursive: true });
    await writeFile(join(config.recordingsRoot, "powerloom-run-10", "c", "video.webm"), "12345");

    const owners = (await (await call("GET", "/artifacts/owners")).json()) as { owner: string; bytes: number }[];

    assert.equal(owners.find((owner) => owner.owner === "powerloom-run-10")?.bytes, 5);
    assert.deepEqual(await (await call("DELETE", "/artifacts/powerloom-run-10?dryRun=true")).json(), { owner: "powerloom-run-10", files: 1, bytes: 5, dryRun: true });
    assert.equal((await call("DELETE", "/artifacts/powerloom-run-10")).status, 200);
    assert.equal((await call("DELETE", "/artifacts/powerloom-run-10")).status, 404);
  });

  test("http_request goes through the proxy with a pass for the given origins, redacted", async () => {
    const answer = (await (await call("POST", "/http-request", { method: "get", url: "http://localhost:5000/api?x=1", allowedOrigins: ["http://localhost:5000"], redact: ["s3cr3t-key"] })).json()) as { status: number; headers: Record<string, string>; body: string };

    assert.equal(answer.status, 200);
    assert.deepEqual(answer.headers, { "content-type": "text/plain" });
    assert.equal(answer.body, "GET http://localhost:5000/api?x=1 origins=http://localhost:5000 key=<secret>");
  });
});
