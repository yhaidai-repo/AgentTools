import type { BackgroundRequest, BackgroundStarted, CommandRequest, CommandResult, EditApplied, EditRequest, FileRead, FileWritten, ReadFileRequest, SandboxAnswer, SandboxClient, SandboxInfo, SandboxWorktree, WriteFileRequest } from "@powerloom/sandbox";
import type { RunSandbox } from "./models/RunSandbox";
import type { RunSandboxIdentity } from "./models/RunSandboxIdentity";
import type { RunWorktree } from "./models/RunWorktree";
import type { RunWorktreeSlot } from "./models/RunWorktreeSlot";
import type { SandboxAccess } from "./models/SandboxAccess";

const SERVICE_LOST_SANDBOX = /^No sandbox /;
const QUIESCE_TIMEOUT_MS = 30_000;
// All the user's processes but the caller's: what an escaped background process of the run is, when the run is over.
const KILL_ALL_PROCESSES = "kill -KILL -1";

/** The run's one sandbox, shared by its shell and its sandbox_* tools: opened on the first use of either (a run with a worktree gets
 *  it mounted; a run without one gets an empty /workspace), reopened once when the service lost it, removed by the runner when
 *  the run ends. Any run with the shell grant gets one: the vault's `sandbox` integration flag gates only the tools. */
export class RunSandboxHandle {
  /** What the run's sandbox tools share: the open sandbox, the repos in it, the repos restored. */
  readonly state: RunSandbox = { info: null, repos: [], restored: [] };
  private identity: RunSandboxIdentity | null = null;
  private opening: Promise<SandboxAnswer<SandboxInfo>> | null = null;
  private mountedWorktree: RunWorktree | null = null;

  /** `access`: null where the host has no sandbox service (SANDBOX_URL, SANDBOX_TOKEN): then nothing opens. */
  constructor(readonly access: SandboxAccess | null, private readonly worktree: RunWorktreeSlot) {}

  get isAvailable(): boolean {
    return this.access !== null;
  }

  /** The run's worktree as the sandbox has it mounted (live, at the runner's own paths); null while there is no sandbox or none was mounted. */
  get mounted(): RunWorktree | null {
    return this.state.info ? this.mountedWorktree : null;
  }

  /** Who the sandbox belongs to; every user of the handle names it, the first one counts. */
  identify(identity: RunSandboxIdentity): void {
    this.identity ??= identity;
  }

  /** Opens the sandbox if it isn't open; calls that come while it opens wait for that one open. */
  ensureOpen(): Promise<SandboxAnswer<SandboxInfo>> {
    if (this.state.info) {
      return Promise.resolve({ ok: true, value: this.state.info });
    }

    this.opening ??= this.open().finally(() => { this.opening = null; });

    return this.opening;
  }

  /** One command in the sandbox (opened first). A service that restarted has lost the sandbox: it is opened again, and the command
   *  runs once more in the fresh one (its processes and files outside the worktree are gone). */
  run(request: CommandRequest, signal?: AbortSignal): Promise<SandboxAnswer<CommandResult>> {
    return this.inSandbox((client, id) => client.run(id, request, signal));
  }

  /** A file of the sandbox, as the sandbox user reads it, numbered by line (opened first; reopened once like a command). */
  readFile(request: ReadFileRequest): Promise<SandboxAnswer<FileRead>> {
    return this.inSandbox((client, id) => client.readFile(id, request));
  }

  editFile(request: EditRequest): Promise<SandboxAnswer<EditApplied>> {
    return this.inSandbox((client, id) => client.edit(id, request));
  }

  writeFile(request: WriteFileRequest): Promise<SandboxAnswer<FileWritten>> {
    return this.inSandbox((client, id) => client.writeFile(id, request));
  }

  /** Starts a process that keeps running after the call, until it is stopped or the run's sandbox is removed. */
  async startBackground(request: BackgroundRequest): Promise<SandboxAnswer<BackgroundStarted>> {
    const opened = await this.ensureOpen();

    if (!opened.ok || !this.access) {
      return opened.ok ? noSandboxAnswer() : opened;
    }

    return this.access.client.startBackground(opened.value.id, request);
  }

  /** Takes a file of the sandbox's output folder out to `destination` (opened first), cut off above `maxBytes`. */
  async download(path: string, destination: string, maxBytes: number): Promise<SandboxAnswer<{ bytes: number }>> {
    const opened = await this.ensureOpen();

    if (!opened.ok || !this.access) {
      return opened.ok ? noSandboxAnswer() : opened;
    }

    return this.access.client.downloadFile(opened.value.id, path, destination, maxBytes);
  }

  /** Removes the sandbox now (the run's, or a throwaway one). */
  async remove(): Promise<void> {
    if (this.access && this.state.info) {
      await this.access.client.remove(this.state.info.id);
    }

    this.forget();
  }

  /** Stops the call named `callId` (the signal of a run that ended). */
  async cancel(callId: string): Promise<void> {
    if (this.access && this.state.info) {
      await this.access.client.cancelCommand(this.state.info.id, callId);
    }
  }

  /** Kills every process the run's commands left in the sandbox, so what the runner reads next from the worktree is not being changed. */
  async quiesce(): Promise<void> {
    if (this.access && this.state.info) {
      await this.access.client.run(this.state.info.id, { command: KILL_ALL_PROCESSES, timeoutMs: QUIESCE_TIMEOUT_MS });
    }
  }

  /** The sandbox is gone (closed by the agent, or lost by the service): the next use opens a new one. */
  forget(): void {
    this.state.info = null;
    this.state.repos = [];
    this.state.restored = [];
    this.mountedWorktree = null;
  }

  // One call to the service for the run's sandbox. A service that restarted has lost the sandbox: it is opened again and the call is made once more.
  private async inSandbox<T>(call: (client: SandboxClient, id: string) => Promise<SandboxAnswer<T>>): Promise<SandboxAnswer<T>> {
    const first = await this.callOnce(call);

    if (first.ok || !SERVICE_LOST_SANDBOX.test(first.message)) {
      return first;
    }

    this.forget();

    return this.callOnce(call);
  }

  private async callOnce<T>(call: (client: SandboxClient, id: string) => Promise<SandboxAnswer<T>>): Promise<SandboxAnswer<T>> {
    const opened = await this.ensureOpen();

    if (!opened.ok || !this.access) {
      return opened.ok ? noSandboxAnswer() : opened;
    }

    return call(this.access.client, opened.value.id);
  }

  private async open(): Promise<SandboxAnswer<SandboxInfo>> {
    if (!this.access || !this.identity) {
      return noSandboxAnswer();
    }

    const worktree = this.worktreeToMount();
    const mount: { worktree?: SandboxWorktree } = worktree ? { worktree: { path: worktree.path, runRepo: worktree.runRepo!, objectsDir: worktree.objectsDir!, ...(worktree.readOnly ? { readOnly: true } : {}) } } : {};
    const answer = await this.access.client.open({ owner: this.identity.owner, ttlMinutes: this.identity.ttlMinutes, image: this.access.image, packageCache: this.access.packageCache, ...mount });

    if (answer.ok) {
      this.state.info = answer.value;
      this.mountedWorktree = worktree;
      this.state.repos = worktree ? [worktree.repo] : [];
    }

    return answer;
  }

  // The worktree the runner prepared: the one it is in now, or the last one (the run's agent has ended, its writers still read).
  private worktreeToMount(): RunWorktree | null {
    const candidate = this.worktree.current ?? this.worktree.last ?? null;

    return candidate?.runRepo && candidate.objectsDir ? candidate : null;
  }
}

function noSandboxAnswer(): { ok: false; message: string; failure: "failed" } {
  return { ok: false, message: "The run has no sandbox: the host has no sandbox service (SANDBOX_URL, SANDBOX_TOKEN), or the run's owner is not known yet.", failure: "failed" };
}
