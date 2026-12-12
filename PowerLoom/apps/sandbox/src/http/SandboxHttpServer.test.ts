import assert from "node:assert/strict";
import { request, type IncomingMessage, type ServerResponse } from "node:http";
import { afterEach, describe, test } from "node:test";
import { FEED_CREDENTIALS_HEADER } from "@powerloom/sandbox";
import type Docker from "dockerode";
import type { SandboxRegistry } from "../docker/SandboxRegistry";
import type { MongoLocalRoutes } from "../mongolocal/MongoLocalRoutes";
import type { SqlLocalRoutes } from "../sqllocal/SqlLocalRoutes";
import { BadRequest } from "./BadRequest";
import { SandboxHttpServer } from "./SandboxHttpServer";
import { SandboxRoutes } from "./SandboxRoutes";

const TOKEN = "token";

interface Answer {
  status: number;
  body: string;
  ended: boolean;
}

interface RoutesLike {
  handle(request: IncomingMessage, response: ServerResponse): Promise<void>;
}

const servers: SandboxHttpServer[] = [];
const unhandled: unknown[] = [];

process.on("unhandledRejection", (reason) => unhandled.push(reason));

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => server.close()));
});

function started(routes: RoutesLike): Promise<number> {
  const server = new SandboxHttpServer(routes as SandboxRoutes, {} as Docker, TOKEN, {});

  servers.push(server);
  server.listen(0);

  return new Promise((resolve) => setTimeout(() => resolve(portOf(server)), 50));
}

function portOf(server: SandboxHttpServer): number {
  return ((server as unknown as { server: { address(): { port: number } } }).server.address()).port;
}

function send(port: number, method: string, path: string, headers: Record<string, string> = {}): Promise<Answer> {
  return new Promise((resolve) => {
    const sent = request({ host: "127.0.0.1", port, method, path, headers: { Authorization: `Bearer ${TOKEN}`, ...headers } }, (answer) => {
      const chunks: Buffer[] = [];

      answer.on("data", (chunk: Buffer) => chunks.push(chunk));
      answer.on("end", () => resolve({ status: answer.statusCode ?? 0, body: Buffer.concat(chunks).toString("utf8"), ended: true }));
      answer.on("error", () => resolve({ status: answer.statusCode ?? 0, body: Buffer.concat(chunks).toString("utf8"), ended: false }));
    });

    sent.on("error", () => resolve({ status: 0, body: "", ended: false }));
    sent.end();
  });
}

type Restore = (...args: unknown[]) => Promise<unknown>;

function realRoutes(restore: Restore = async () => ({ ok: true, value: "restored" }), signal: AbortSignal = new AbortController().signal): SandboxRoutes {
  const sandbox = { info: { owner: "o" }, signal, packages: { restore } };
  const registry = { find: () => ({ ok: true, value: sandbox }) } as unknown as SandboxRegistry;

  return new SandboxRoutes(registry, {} as SqlLocalRoutes, {} as MongoLocalRoutes);
}

function header(value: unknown): Record<string, string> {
  return { [FEED_CREDENTIALS_HEADER]: Buffer.from(JSON.stringify(value)).toString("base64") };
}

describe("SandboxHttpServer", () => {
  test("a malformed percent escape in the path is a 400, not a 500", async () => {
    const port = await started(realRoutes());

    assert.equal((await send(port, "GET", "/sandboxes/%E0%A4%A")).status, 400);
  });

  test("a restore header that is JSON of the wrong shape is a 400", async () => {
    const port = await started(realRoutes());

    assert.equal((await send(port, "PUT", "/sandboxes/s1/restore/repo", header({ not: "a list" }))).status, 400);
    assert.equal((await send(port, "PUT", "/sandboxes/s1/restore/repo", header([{ urlPrefixes: "x", username: "u", password: "p" }]))).status, 400);
  });

  test("a restore header of the right shape is taken", async () => {
    const port = await started(realRoutes());
    const sent = header([{ urlPrefixes: ["https://feed.example/"], username: "u", password: "p" }]);

    assert.equal((await send(port, "PUT", "/sandboxes/s1/restore/repo", sent)).status, 200);
  });

  test("an error after the headers went out ends the answer instead of throwing again", async () => {
    const port = await started({
      handle: async (_request, response) => {
        response.writeHead(200, { "Content-Length": "100" });
        response.write("partial");

        throw new BadRequest("late");
      },
    });

    const answer = await send(port, "GET", "/anything");

    assert.equal(answer.ended, false);
    assert.deepEqual(unhandled, []);
  });

  test("any other error after the headers went out also ends the answer", async () => {
    const port = await started({
      handle: async (_request, response) => {
        response.writeHead(200, { "Content-Length": "100" });
        response.write("partial");

        throw new Error("late");
      },
    });

    assert.equal((await send(port, "GET", "/anything")).ended, false);
  });

  test("a restore is aborted when its caller's connection closes while it runs", async () => {
    let restoreSignal: AbortSignal | null = null;
    const port = await started(realRoutes(async (...args) => {
      restoreSignal = args[4] as AbortSignal;

      return new Promise(() => undefined);
    }));
    const sent = request({ host: "127.0.0.1", port, method: "PUT", path: "/sandboxes/s1/restore/repo", headers: { Authorization: `Bearer ${TOKEN}` } });

    sent.on("error", () => undefined);
    sent.end("tar bytes");
    await new Promise((resolve) => setTimeout(resolve, 100));

    assert.equal((restoreSignal as AbortSignal | null)?.aborted, false);

    sent.destroy();
    await new Promise((resolve) => setTimeout(resolve, 100));

    assert.equal((restoreSignal as AbortSignal | null)?.aborted, true);
  });

  test("a restore is aborted when its sandbox is removed, and one that answered is not", async () => {
    const closing = new AbortController();
    const signals: AbortSignal[] = [];
    const port = await started(realRoutes(async (...args) => {
      signals.push(args[4] as AbortSignal);

      return signals.length === 1 ? { ok: true, value: "restored" } : new Promise(() => undefined);
    }, closing.signal));

    assert.equal((await send(port, "PUT", "/sandboxes/s1/restore/repo")).status, 200);
    await new Promise((resolve) => setTimeout(resolve, 50));

    assert.equal(signals[0].aborted, false);

    closing.abort();

    assert.equal(signals[0].aborted, true);
  });
});
