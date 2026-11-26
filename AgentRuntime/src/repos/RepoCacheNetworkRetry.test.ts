import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { gunzipSync } from "node:zlib";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { ShellTestScratch } from "../testSupport/shellTestScratch";
import { RepoCache } from "./RepoCache";

// KI-028: the cache's partial clone of a remote served over smart HTTP (git http-backend), with some requests answered by an error
// status instead, as a flaky connection or a refusing remote gives them. The clone's checkout downloads the file contents, so a
// request that wants the file's blob is one of the checkout, not of the clone's fetch.
const NO_RETRY_WAIT = { attempts: 3, firstDelayMs: 0 };
const ALWAYS = Number.MAX_SAFE_INTEGER;
const scratches: ShellTestScratch[] = [];
const servers: Server[] = [];

interface Remote {
  url: string;
  blob: string;
}

function bareRemote(scratch: ShellTestScratch): { bare: string; blob: string } {
  const bare = scratch.folder("remote.git");
  const seed = scratch.folder("seed");
  const git = (args: string[], cwd?: string) => execFileSync("git", args, { cwd, stdio: "pipe", env: scratch.runnerEnv }).toString().trim();

  git(["init", "--quiet", "--bare", "-b", "main", bare]);
  git(["config", "uploadpack.allowFilter", "true"], bare);
  git(["config", "uploadpack.allowAnySHA1InWant", "true"], bare);
  git(["clone", "--quiet", bare, seed]);
  scratch.file(`${seed}/a.txt`, "one\n");
  git(["add", "."], seed);
  git(["-c", "user.name=t", "-c", "user.email=t@t", "commit", "--quiet", "-m", "base"], seed);
  git(["push", "--quiet", "origin", "HEAD:main"], seed);

  return { bare, blob: git(["rev-parse", "main:a.txt"], bare) };
}

async function bodyOf(request: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];

  for await (const chunk of request) {
    chunks.push(chunk as Buffer);
  }

  return Buffer.concat(chunks);
}

function readableBody(request: IncomingMessage, body: Buffer): string {
  return (request.headers["content-encoding"] === "gzip" ? gunzipSync(body) : body).toString("latin1");
}

// git http-backend as a CGI program: the request in its variables and stdin, the answer's headers and body on its stdout.
async function backend(scratch: ShellTestScratch, request: IncomingMessage, body: Buffer): Promise<Buffer> {
  const url = new URL(request.url ?? "/", "http://localhost");
  const cgi = spawn("git", ["http-backend"], {
    env: {
      ...scratch.runnerEnv,
      GIT_PROJECT_ROOT: scratch.root,
      GIT_HTTP_EXPORT_ALL: "1",
      PATH_INFO: url.pathname,
      QUERY_STRING: url.search.slice(1),
      REQUEST_METHOD: request.method ?? "GET",
      CONTENT_TYPE: request.headers["content-type"] ?? "",
      CONTENT_LENGTH: String(body.length),
      HTTP_CONTENT_ENCODING: String(request.headers["content-encoding"] ?? ""),
      HTTP_GIT_PROTOCOL: String(request.headers["git-protocol"] ?? ""),
      REMOTE_ADDR: "127.0.0.1",
    },
  });
  const chunks: Buffer[] = [];

  cgi.stdout.on("data", (chunk: Buffer) => chunks.push(chunk));
  cgi.stdin.end(body);
  await new Promise((resolve) => cgi.on("close", resolve));

  return Buffer.concat(chunks);
}

function answerCgi(output: Buffer, response: ServerResponse): void {
  const end = output.indexOf("\r\n\r\n");
  const lines = output.subarray(0, end).toString().split("\r\n");
  const headers = Object.fromEntries(lines.map((line) => [line.slice(0, line.indexOf(":")), line.slice(line.indexOf(":") + 1).trim()]));
  const status = Number((headers.Status ?? "200").split(" ")[0]);

  delete headers.Status;
  response.writeHead(status, headers).end(output.subarray(end + 4));
}

// Serves the bare repo, but answers the first `refusal.times` requests that `refusal.matches` picks with `refusal.status`.
async function serve(refusal: { status: number; times: number; matches: (body: string, remote: Remote) => boolean }): Promise<{ scratch: ShellTestScratch; remote: Remote; refused: () => number }> {
  const scratch = new ShellTestScratch();
  const { blob } = bareRemote(scratch);
  let refused = 0;
  let remote: Remote = { url: "", blob };

  const server = createServer(async (request, response) => {
    const body = await bodyOf(request);

    if (refused < refusal.times && refusal.matches(readableBody(request, body), remote)) {
      refused += 1;
      response.writeHead(refusal.status).end();

      return;
    }

    answerCgi(await backend(scratch, request, body), response);
  });

  scratches.push(scratch);
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  remote = { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/remote.git`, blob };

  return { scratch, remote, refused: () => refused };
}

const anyRequest = () => true;
const wantsTheFile = (body: string, remote: Remote) => body.includes(`want ${remote.blob}`);

async function acquire(scratch: ShellTestScratch, remote: Remote): Promise<Record<string, string>> {
  const cache = new RepoCache({ root: `${scratch.root}/cache`, refreshMinutes: 30, gitRetry: NO_RETRY_WAIT });

  return scratch.withProcessEnv(() => cache.acquire([{ name: "app", remoteUrl: remote.url, defaultBranch: "main" }]));
}

describe("RepoCache on a flaky remote", () => {
  beforeEach(() => {
    mock.method(console, "warn", () => undefined);
  });

  afterEach(() => {
    mock.restoreAll();
    servers.splice(0).forEach((server) => server.close());
    scratches.splice(0).forEach((scratch) => scratch.dispose());
  });

  it("clones when a try after a server error in the clone's fetch works", async () => {
    const { scratch, remote, refused } = await serve({ status: 503, times: 2, matches: anyRequest });

    const commits = await acquire(scratch, remote);

    assert.match(commits.app, /^[0-9a-f]{40}$/);
    assert.equal(refused(), 2);
    assert.equal(readFileSync(`${scratch.root}/cache/app/a.txt`, "utf8").replace(/\r\n/g, "\n"), "one\n");
  });

  it("clones when a try after a server error in the checkout's download works", async () => {
    const { scratch, remote, refused } = await serve({ status: 503, times: 2, matches: wantsTheFile });

    await acquire(scratch, remote);

    assert.equal(refused(), 2);
    assert.equal(readFileSync(`${scratch.root}/cache/app/a.txt`, "utf8").replace(/\r\n/g, "\n"), "one\n");
  });

  it("gives up after the configured tries and leaves no clone without files", async () => {
    const { scratch, remote, refused } = await serve({ status: 503, times: ALWAYS, matches: wantsTheFile });

    await assert.rejects(acquire(scratch, remote), /git reset --hard HEAD: exit code 128/);
    assert.equal(refused(), NO_RETRY_WAIT.attempts);
    assert.equal(existsSync(`${scratch.root}/cache/app`), false);
  });

  it("gives up after the configured tries when the clone's fetch keeps failing", async () => {
    const { scratch, remote, refused } = await serve({ status: 503, times: ALWAYS, matches: anyRequest });

    await assert.rejects(acquire(scratch, remote), /returned error: 503/);
    assert.equal(refused(), NO_RETRY_WAIT.attempts);
  });

  it("fails at once when the remote refuses", async () => {
    const { scratch, remote, refused } = await serve({ status: 404, times: ALWAYS, matches: anyRequest });

    await assert.rejects(acquire(scratch, remote), /repository '.*' not found/);
    assert.equal(refused(), 1);
  });
});
