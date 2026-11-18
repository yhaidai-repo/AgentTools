import { createWriteStream } from "node:fs";
import { rm } from "node:fs/promises";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { Dispatcher } from "undici";
import type { BackgroundRequest } from "./models/BackgroundRequest";
import type { BackgroundStarted } from "./models/BackgroundStarted";
import type { CommandRequest } from "./models/CommandRequest";
import type { CommandResult } from "./models/CommandResult";
import type { CopiedFile } from "./models/CopiedFile";
import type { DispatcherFor } from "./models/DispatcherFor";
import type { EditApplied } from "./models/EditApplied";
import type { EditRequest } from "./models/EditRequest";
import type { FeedCredential } from "./models/FeedCredential";
import type { FileRead } from "./models/FileRead";
import type { FileWritten } from "./models/FileWritten";
import type { OpenSandboxRequest } from "./models/OpenSandboxRequest";
import type { PackageAddition } from "./models/PackageAddition";
import type { PatchApplied } from "./models/PatchApplied";
import type { ReadFileRequest } from "./models/ReadFileRequest";
import type { RepoUploaded } from "./models/RepoUploaded";
import type { RestoreProgress } from "./models/RestoreProgress";
import type { RestoreResult } from "./models/RestoreResult";
import type { SandboxAnswer } from "./models/SandboxAnswer";
import type { SandboxesRemoved } from "./models/SandboxesRemoved";
import type { SandboxInfo } from "./models/SandboxInfo";
import type { SandboxRequestOptions } from "./models/SandboxRequestOptions";
import type { SandboxSummary } from "./models/SandboxSummary";
import type { SessionOutput } from "./models/SessionOutput";
import type { SessionStartRequest } from "./models/SessionStartRequest";
import type { SqlBackup } from "./models/SqlBackup";
import type { SqlBackupRequest } from "./models/SqlBackupRequest";
import type { SqlHostAddress } from "./models/SqlHostAddress";
import type { SqlInstanceConnection } from "./models/SqlInstanceConnection";
import type { SqlInstanceSummary } from "./models/SqlInstanceSummary";
import type { SqlLoadResult } from "./models/SqlLoadResult";
import type { SqlPortPublication } from "./models/SqlPortPublication";
import type { SqlPortWish } from "./models/SqlPortWish";
import type { SqlRestoreRequest } from "./models/SqlRestoreRequest";
import type { SqlRestoreResult } from "./models/SqlRestoreResult";
import type { StdinRequest } from "./models/StdinRequest";
import type { WriteFileRequest } from "./models/WriteFileRequest";
import { FEED_CREDENTIALS_HEADER, PACKAGE_ADDITIONS_HEADER, PACKAGE_HOSTS_HEADER, RESTORE_CALL_TIMEOUT_MS } from "./sandboxConstants";
import { waitingDispatcher } from "./waitingDispatcher";

// Every call but a command answers in seconds; a command's call waits for its own timeout plus this margin.
const REQUEST_TIMEOUT_MS = 60_000;
const COMMAND_MARGIN_MS = 30_000;
// Copying a repo in streams its whole checkout; a restore downloads its packages too (RESTORE_CALL_TIMEOUT_MS).
const UPLOAD_TIMEOUT_MS = 10 * 60_000;
const MAX_PROBLEM_CHARS = 300;
// A Local SQL Server's first start pulls its image; a backup, restore or reset of a large database takes minutes, a load of a
// snapshot folder longer.
const SQL_WORK_TIMEOUT_MS = 10 * 60_000;
const SQL_LOAD_TIMEOUT_MS = 30 * 60_000;

// The sandbox service (apps/sandbox): the only PowerLoom service with Docker access. Every call carries its token.
export class SandboxClient {
  constructor(
    private readonly url: string,
    private readonly token: string,
    private readonly fetcher: typeof fetch = fetch,
    private readonly dispatcherFor: DispatcherFor = waitingDispatcher,
  ) {}

  health(): Promise<SandboxAnswer<unknown>> {
    return this.call("GET", "/health");
  }

  open(request: OpenSandboxRequest): Promise<SandboxAnswer<SandboxInfo>> {
    return this.call("POST", "/sandboxes", request);
  }

  /** Copies a repo in from a tar stream of its files; the service makes it a fresh git repo with one commit. */
  uploadRepo(id: string, name: string, tar: ReadableStream<Uint8Array>, message: string): Promise<SandboxAnswer<RepoUploaded>> {
    const path = `/sandboxes/${encodeURIComponent(id)}/repos/${encodeURIComponent(name)}?message=${encodeURIComponent(message)}`;

    return this.send("PUT", path, { body: tar, contentType: "application/x-tar", timeoutMs: UPLOAD_TIMEOUT_MS });
  }

  /** Copies one file into the sandbox as bytes, into its own copied-files folder (never a repo or the run's worktree), under `name` (one plain name: the service refuses
   *  any other, and a file over the cap). The answer holds where it is, its size and its SHA-256, read back inside the sandbox from what was written. */
  copyFile(id: string, name: string, bytes: Uint8Array, signal?: AbortSignal): Promise<SandboxAnswer<CopiedFile>> {
    return this.send("PUT", `/sandboxes/${encodeURIComponent(id)}/copies/${encodeURIComponent(name)}`, { body: Buffer.from(bytes), contentType: "application/octet-stream", timeoutMs: UPLOAD_TIMEOUT_MS, signal });
  }

  /** Restores a repo's packages from its unchanged files (the tar), in a container of its own with the feeds' sign-ins;
   *  `target` is a solution, project or folder of the repo, or the repo's root when empty; `hosts` the vault's package
   *  hosts, the only ones the restore may reach; `additions` NuGet packages it adds to projects first, into the cache. With `siblings` (repo folder names) the tar holds the
   *  repo's folder and each sibling's side by side, so a solution's references to a sibling repo (`..\Shared\x.csproj`) are found. */
  restore(id: string, repo: string, target: string, tar: ReadableStream<Uint8Array>, credentials: FeedCredential[], hosts: string[], additions: PackageAddition[] = [], siblings: string[] = []): Promise<SandboxAnswer<RestoreResult>> {
    const siblingsQuery = siblings.length > 0 ? `&siblings=${encodeURIComponent(siblings.join(","))}` : "";
    const path = `/sandboxes/${encodeURIComponent(id)}/restore/${encodeURIComponent(repo)}?target=${encodeURIComponent(target)}${siblingsQuery}`;
    const headers = { [FEED_CREDENTIALS_HEADER]: base64Json(credentials), [PACKAGE_HOSTS_HEADER]: base64Json(hosts), [PACKAGE_ADDITIONS_HEADER]: base64Json(additions) };

    return this.send("PUT", path, { body: tar, contentType: "application/x-tar", timeoutMs: RESTORE_CALL_TIMEOUT_MS, headers });
  }

  /** What the restore of `repo` that is still running does now; null when none runs. */
  restoreProgress(id: string, repo: string): Promise<SandboxAnswer<RestoreProgress | null>> {
    return this.call("GET", `/sandboxes/${encodeURIComponent(id)}/restore/${encodeURIComponent(repo)}`);
  }

  /** Runs a command to its end. `signal`: aborting it stops waiting; stop the process itself with cancelCommand. */
  run(id: string, request: CommandRequest, signal?: AbortSignal): Promise<SandboxAnswer<CommandResult>> {
    return this.call("POST", `/sandboxes/${encodeURIComponent(id)}/commands`, request, request.timeoutMs + COMMAND_MARGIN_MS, signal);
  }

  /** Kills the process group of the running command named `callId`; the answer says whether one was running. */
  cancelCommand(id: string, callId: string): Promise<SandboxAnswer<{ stopped: boolean }>> {
    return this.call("DELETE", `/sandboxes/${encodeURIComponent(id)}/commands/${encodeURIComponent(callId)}`);
  }

  /** Starts a process that keeps running after the call, in its own process group; it ends with the sandbox. */
  startBackground(id: string, request: BackgroundRequest): Promise<SandboxAnswer<BackgroundStarted>> {
    return this.call("POST", `/sandboxes/${encodeURIComponent(id)}/background`, request, request.yieldMs + COMMAND_MARGIN_MS);
  }

  /** Stops a background process (and everything it started); the answer is its last output. */
  stopBackground(id: string, sessionId: string): Promise<SandboxAnswer<SessionOutput>> {
    return this.call("DELETE", `/sandboxes/${encodeURIComponent(id)}/background/${encodeURIComponent(sessionId)}`);
  }

  startSession(id: string, request: SessionStartRequest): Promise<SandboxAnswer<SessionOutput>> {
    return this.call("POST", `/sandboxes/${encodeURIComponent(id)}/sessions`, request, request.yieldMs + COMMAND_MARGIN_MS);
  }

  writeStdin(id: string, sessionId: string, request: StdinRequest): Promise<SandboxAnswer<SessionOutput>> {
    return this.call("POST", `/sandboxes/${encodeURIComponent(id)}/sessions/${encodeURIComponent(sessionId)}/stdin`, request, request.yieldMs + COMMAND_MARGIN_MS);
  }

  /** Streams a file of the sandbox's output folder (/workspace/.out) to `destination` on this machine; refused when it is over `maxBytes`. */
  async downloadFile(id: string, path: string, destination: string, maxBytes: number): Promise<SandboxAnswer<{ bytes: number }>> {
    const query = `path=${encodeURIComponent(path)}&maxBytes=${maxBytes}`;
    const dispatcher = this.dispatcherFor(UPLOAD_TIMEOUT_MS);

    try {
      return await downloaded(await this.sendRaw("GET", `/sandboxes/${encodeURIComponent(id)}/export?${query}`, UPLOAD_TIMEOUT_MS, dispatcher), destination, maxBytes);
    } finally {
      await dispatcher.destroy();
    }
  }

  applyPatch(id: string, patch: string): Promise<SandboxAnswer<PatchApplied>> {
    return this.call("POST", `/sandboxes/${encodeURIComponent(id)}/patch`, { patch });
  }

  edit(id: string, request: EditRequest): Promise<SandboxAnswer<EditApplied>> {
    return this.call("POST", `/sandboxes/${encodeURIComponent(id)}/edit`, request);
  }

  /** A file of the sandbox as the sandbox user reads it, numbered by line. */
  readFile(id: string, request: ReadFileRequest): Promise<SandboxAnswer<FileRead>> {
    return this.call("POST", `/sandboxes/${encodeURIComponent(id)}/read`, request);
  }

  writeFile(id: string, request: WriteFileRequest): Promise<SandboxAnswer<FileWritten>> {
    return this.call("PUT", `/sandboxes/${encodeURIComponent(id)}/files`, request);
  }

  list(ownerPrefix: string): Promise<SandboxAnswer<SandboxSummary[]>> {
    return this.call("GET", `/sandboxes?ownerPrefix=${encodeURIComponent(ownerPrefix)}`);
  }

  remove(id: string): Promise<SandboxAnswer<SandboxesRemoved>> {
    return this.call("DELETE", `/sandboxes/${encodeURIComponent(id)}`);
  }

  removeOwned(owner: string): Promise<SandboxAnswer<SandboxesRemoved>> {
    return this.call("DELETE", `/sandboxes?owner=${encodeURIComponent(owner)}`);
  }

  removeByPrefix(ownerPrefix: string): Promise<SandboxAnswer<SandboxesRemoved>> {
    return this.call("DELETE", `/sandboxes?ownerPrefix=${encodeURIComponent(ownerPrefix)}`);
  }

  /** Starts a Local SQL Server container for the vault; its answer is the only one that carries the password. `memoryMb`: its memory limit; the service's own when left out. `port`: the loopback port to publish; one of the service's range when none is named. */
  provisionSql(vault: string, name: string, memoryMb?: number, port: SqlPortWish = {}): Promise<SandboxAnswer<SqlInstanceConnection>> {
    return this.call("POST", "/sql-local", { vault, name, memoryMb, ...port }, SQL_WORK_TIMEOUT_MS);
  }

  /** Publishes a loopback port of this PC on an existing container: one that has none is recreated with it (data and backups stay on their volumes). `port`: one of the service's range when none is named. A container that was stopped is recreated and left stopped. */
  publishSqlPort(vault: string, name: string, port: SqlPortWish = {}): Promise<SandboxAnswer<SqlPortPublication>> {
    return this.call("POST", `${sqlPath(vault, name)}/port`, { ...port }, SQL_WORK_TIMEOUT_MS);
  }

  listSql(vault: string): Promise<SandboxAnswer<SqlInstanceSummary[]>> {
    return this.call("GET", `/sql-local?vault=${encodeURIComponent(vault)}`);
  }

  /** The hosts that may be trusted as SQL Servers PowerLoom started, every vault's: running containers under their derived names, with their addresses. Not the list of instances: a stopped one is not here. */
  sqlHosts(): Promise<SandboxAnswer<SqlHostAddress[]>> {
    return this.call("GET", "/sql-local/hosts");
  }

  /** The hosts that may be trusted as Mongo servers PowerLoom started, every vault's: running containers under their derived names, with their addresses. */
  mongoHosts(): Promise<SandboxAnswer<SqlHostAddress[]>> {
    return this.call("GET", "/mongo-local/hosts");
  }

  sqlConnection(vault: string, name: string): Promise<SandboxAnswer<SqlInstanceConnection>> {
    return this.call("GET", sqlPath(vault, name));
  }

  /** Loads a snapshot folder (as a tar) into `database`, created when missing; a successful load becomes the template. */
  loadSql(vault: string, name: string, database: string, tar: Uint8Array<ArrayBuffer>): Promise<SandboxAnswer<SqlLoadResult>> {
    const path = `${sqlPath(vault, name)}/load?database=${encodeURIComponent(database)}`;

    return this.send("PUT", path, { body: tar, contentType: "application/x-tar", timeoutMs: SQL_LOAD_TIMEOUT_MS });
  }

  createSqlBackup(vault: string, name: string, request: SqlBackupRequest): Promise<SandboxAnswer<SqlBackup>> {
    return this.call("POST", `${sqlPath(vault, name)}/backups`, request, SQL_WORK_TIMEOUT_MS);
  }

  listSqlBackups(vault: string, name: string): Promise<SandboxAnswer<SqlBackup[]>> {
    return this.call("GET", `${sqlPath(vault, name)}/backups`);
  }

  deleteSqlBackup(vault: string, name: string, id: string): Promise<SandboxAnswer<null>> {
    return this.call("DELETE", `${sqlPath(vault, name)}/backups/${encodeURIComponent(id)}`);
  }

  /** Restores a backup into the database (after an automatic backup of what it replaces) or, with `asDatabase`, under a new name. */
  restoreSql(vault: string, name: string, request: SqlRestoreRequest): Promise<SandboxAnswer<SqlRestoreResult>> {
    return this.call("POST", `${sqlPath(vault, name)}/restore`, request, SQL_WORK_TIMEOUT_MS);
  }

  /** Restores the template over the database, after an automatic backup. */
  resetSql(vault: string, name: string, database: string): Promise<SandboxAnswer<SqlRestoreResult>> {
    return this.call("POST", `${sqlPath(vault, name)}/reset`, { database }, SQL_WORK_TIMEOUT_MS);
  }

  /** Removes the container; its data and backup volumes only with `volumes`. */
  removeSql(vault: string, name: string, volumes: boolean): Promise<SandboxAnswer<null>> {
    return this.call("DELETE", `${sqlPath(vault, name)}?volumes=${volumes}`);
  }

  private call<T>(method: string, path: string, body?: unknown, timeoutMs = REQUEST_TIMEOUT_MS, signal?: AbortSignal): Promise<SandboxAnswer<T>> {
    const json = body === undefined ? undefined : JSON.stringify(body);

    return this.send(method, path, { body: json, contentType: json === undefined ? undefined : "application/json", timeoutMs, signal });
  }

  // The service's response as it is, for a caller that reads its body itself.
  private async sendRaw(method: string, path: string, timeoutMs: number, dispatcher: Dispatcher): Promise<Response | { message: string }> {
    try {
      return await this.fetcher(`${this.url}${path}`, this.requestInit(method, { timeoutMs }, dispatcher));
    } catch (error) {
      return { message: `The sandbox service at ${this.url} doesn't answer (${(error as Error).message}).` };
    }
  }

  private async send<T>(method: string, path: string, options: SandboxRequestOptions): Promise<SandboxAnswer<T>> {
    const dispatcher = this.dispatcherFor(options.timeoutMs);

    try {
      const response = await this.fetcher(`${this.url}${path}`, this.requestInit(method, options, dispatcher));

      return await answerOf<T>(response);
    } catch (error) {
      return { ok: false, message: `The sandbox service at ${this.url} doesn't answer (${(error as Error).message}).`, failure: "failed" };
    } finally {
      await dispatcher.destroy();
    }
  }

  private requestInit(method: string, options: SandboxRequestOptions, dispatcher: Dispatcher): RequestInit {
    const headers: Record<string, string> = { ...options.headers, Authorization: `Bearer ${this.token}` };

    if (options.contentType) {
      headers["Content-Type"] = options.contentType;
    }

    // `duplex`: a streamed body (the repo upload) needs it in Node's fetch; `dispatcher` is Node's fetch's own option.
    return { method, headers, body: options.body, signal: withTimeout(options), duplex: "half", dispatcher } as RequestInit;
  }
}

// The call's own timeout, and the caller's signal when it sends one.
function withTimeout(options: SandboxRequestOptions): AbortSignal {
  const timeout = AbortSignal.timeout(options.timeoutMs);

  return options.signal ? AbortSignal.any([timeout, options.signal]) : timeout;
}

// A downloaded body goes to the file, and is cut off (the file removed) the moment it passes the cap.
async function downloaded(response: Response | { message: string }, destination: string, maxBytes: number): Promise<SandboxAnswer<{ bytes: number }>> {
  if (!(response instanceof Response)) {
    return { ok: false, message: response.message, failure: "failed" };
  }

  if (!response.ok || !response.body) {
    const answer = await answerOf<unknown>(response);

    return answer.ok ? { ok: false, message: "The sandbox service sent no file.", failure: "failed" } : answer;
  }

  let bytes = 0;
  const counter = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      bytes += chunk.length;
      done(bytes > maxBytes ? new Error(`the file is over ${maxBytes} bytes`) : null, chunk);
    },
  });

  try {
    await pipeline(Readable.fromWeb(response.body as import("node:stream/web").ReadableStream), counter, createWriteStream(destination));

    return { ok: true, value: { bytes } };
  } catch (error) {
    await rm(destination, { force: true });

    return { ok: false, message: `Taking the file out of the sandbox failed (${(error as Error).message}).`, failure: "failed" };
  }
}

function sqlPath(vault: string, name: string): string {
  return `/sql-local/${encodeURIComponent(vault)}/${encodeURIComponent(name)}`;
}

function base64Json(value: unknown): string {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64");
}

async function answerOf<T>(response: Response): Promise<SandboxAnswer<T>> {
  if (response.status === 401) {
    return { ok: false, message: "The sandbox service refused the token: SANDBOX_TOKEN must be the same for the agent-runner and the sandbox service.", failure: "denied" };
  }

  const text = await response.text();

  if (!response.ok) {
    return { ok: false, message: problemText(text, response), failure: response.status === 422 ? "refused" : "failed" };
  }

  return { ok: true, value: (text ? JSON.parse(text) : null) as T };
}

// The service answers errors as problem details, their `detail` the sentence for the agent; the Local SQL routes answer {error}.
function problemText(text: string, response: Response): string {
  try {
    const problem = JSON.parse(text) as { detail?: string; title?: string; error?: string };

    return problem.detail ?? problem.error ?? problem.title ?? `${response.status} ${response.statusText}`;
  } catch {
    return `${response.status} ${response.statusText}: ${text.slice(0, MAX_PROBLEM_CHARS)}`;
  }
}
