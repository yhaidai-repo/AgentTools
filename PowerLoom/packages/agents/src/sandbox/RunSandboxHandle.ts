import type { BackgroundRequest, BackgroundStarted, CommandRequest, CommandResult, EditApplied, EditRequest, FileRead, FileWritten, ReadFileRequest, SandboxAnswer, SandboxClient, SandboxInfo, SandboxWorktree, WriteFileRequest } from "@powerloom/sandbox";
import { CallsInFlight } from "./CallsInFlight";
import type { RunSandbox } from "./models/RunSandbox";
import type { RunSandboxIdentity } from "./models/RunSandboxIdentity";
import type { RunWorktree } from "./models/RunWorktree";
import type { RunWorktreeSlot } from "./models/RunWorktreeSlot";
import type { SandboxAccess } from "./models/SandboxAccess";

const SERVICE_LOST_SANDBOX = /^No sandbox /;
// The service stopped the sandbox because its disk passed the cap: the call is not made again in a fresh one (it would fill that too), but the next use opens one.
const SERVICE_STOPPED_SANDBOX = /^The sandbox \S+ was stopped and removed/;

/** The run's one sandbox, shared by its shell and its sandbox_* tools: opened on the first use of either (a run with a worktree gets
 *  it mounted; a run without one gets an empty /workspace), reopened once when the service lost it, removed by the runner when
 *  the run ends. Any run with the shell grant gets one: the vault's `sandbox` integration flag gates only the tools. */
export class RunSandboxHandle {
  /** What the run's sandbox tools share: the open sandbox, the repos in it, the repos restored. */
  readonly state: RunSandbox = { info: null, repos: [], restored: [], copied: [], hasCopies: false, submoduleNotes: [] };
  private identity: RunSandboxIdentity | null = null;
  private opening: Promise<SandboxAnswer<SandboxInfo>> | null = null;
  private mountedWorktree: RunWorktree | null = null;
  private isQuiesced = false;
  /** The shell calls of the run that are running (the agent's commands, the build route's, run_command). */
  readonly calls = new CallsInFlight();

  /** `access`: null where the host has no sandbox service (SANDBOX_URL, SANDBOX_TOKEN): then nothing opens. */
  constructor(readonly access: SandboxAccess | null, private readonly worktree: RunWorktreeSlot) {}

  get isAvailable(): boolean {
    return this.access !== null;
  }

  /** The run's worktree as the sandbox has it mounted (live, at the runner's own paths); null while there is no sandbox or none was mounted. */
  get mounted(): RunWorktree | null {
    return this.state.info ? this.mountedWorktree : null;
  }

  /** A run with no repo and no worktree has nothing to build in its sandbox: all of its /workspace is then a memory-backed filesystem of a fixed size (the service's `scratch`),
   *  so what a command writes there cannot fill the host's disk. Asked when the sandbox opens, not before: the run's worktree is told to its slot after the tools are made. The default is the ordinary workspace volume. */
  hasNoRepo: () => boolean = () => false;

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

  /** Removes the sandbox now (the run's, or a throwaway one). False, and logged, when it could not be removed: the service keeps it registered, so the sandbox's expiry
   *  and the runner's cleanup try again. */
  async remove(): Promise<boolean> {
    const id = this.state.info?.id;

    this.forget();

    if (!this.access || id === undefined) {
      return true;
    }

    const removed = await this.access.client.remove(id);

    if (!removed.ok && !isGone(removed.message)) {
      console.error(`removing sandbox ${id} failed: ${removed.message}`);
    }

    return removed.ok || isGone(removed.message);
  }

  /** Stops the call named `callId` (the signal of a run that ended). */
  async cancel(callId: string): Promise<void> {
    if (this.access && this.state.info) {
      await this.access.client.cancelCommand(this.state.info.id, callId);
    }
  }

  /** Ends every process the run's commands left, so what the runner reads next from the worktree is not being changed: the sandbox is removed, and Docker ends
   *  everything in its container at once (a kill script inside it can be skipped by the agent's own login profile, and does not catch a process that forks
   *  while it runs). A sandbox that is still being opened is waited for first, so the removal does not miss it. Nothing of the run is lost with it: the worktree and
   *  the run's git dir are volumes. The run is over: a later use (the writers' `planning inspect`, or a late call of the agent's) opens a fresh sandbox whose
   *  mounts are all read-only, so nothing can write the worktree or the git dir again (a late call is answered by a worktree it cannot write, not refused: a refusal
   *  would stop the writers' `planning inspect` too), and the bundle of the run's branch is made in a throwaway one (handOverRunBranch). A sandbox that cannot be removed throws, and the service keeps it registered. */
  async quiesce(): Promise<void> {
    this.isQuiesced = true;

    await this.opening?.catch(() => undefined);

    if (!this.access || !this.state.info) {
      return;
    }

    const id = this.state.info.id;

    this.forget();

    const removed = await this.access.client.remove(id);

    if (!removed.ok && !isGone(removed.message)) {
      throw new Error(`the run's sandbox could not be removed, so its processes may still be running: ${removed.message}`);
    }
  }

  /** The handle is for a run that starts again (a test; the runner makes a handle for every run): its sandboxes open writable again after a quiesce. */
  rearm(): void {
    this.isQuiesced = false;
  }

  /** Asks the service whether the run's sandbox is still there, and forgets it when it is not (the disk guard stopped it, or it expired): `sandbox_open` then opens a new one. A look that
   *  fails keeps it. */
  async forgetIfGone(): Promise<void> {
    const id = this.state.info?.id;

    if (!this.access || !this.identity || id === undefined) {
      return;
    }

    try {
      const listed = await this.access.client.list(this.identity.owner);

      if (listed.ok && !listed.value.some((entry) => entry.id === id)) {
        this.forget();
      }
    } catch {
      // The service could not be asked: the sandbox is kept.
    }
  }

  /** The sandbox is gone (closed by the agent, or lost by the service): the next use opens a new one. */
  forget(): void {
    this.state.info = null;
    this.state.repos = [];
    this.state.restored = [];
    this.state.copied = [];
    this.state.hasCopies = false;
    this.mountedWorktree = null;
  }

  // One call to the service for the run's sandbox. A service that restarted has lost the sandbox: it is opened again and the call is made once more.
  private async inSandbox<T>(call: (client: SandboxClient, id: string) => Promise<SandboxAnswer<T>>): Promise<SandboxAnswer<T>> {
    const first = await this.callOnce(call);

    if (!first.ok && SERVICE_STOPPED_SANDBOX.test(first.message)) {
      this.forget();
    }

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
    const mount: { worktree?: SandboxWorktree } = worktree ? { worktree: { path: worktree.path, runRepo: worktree.runRepo!, objectsDir: worktree.objectsDir!, ...(worktree.readOnly || this.isQuiesced ? { readOnly: true } : {}) } } : {};
    const answer = await this.access.client.open({ owner: this.identity.owner, ttlMinutes: this.identity.ttlMinutes, image: this.access.image, packageCache: this.access.packageCache, ...mount, ...(!worktree && this.hasNoRepo() ? { scratch: true } : {}) });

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

/** The service answers "No sandbox ..." for one it does not have, and "... was stopped and removed ..." for one its disk guard removed: either way it was removed already, which is what was asked. */
export function isGone(message: string): boolean {
  return SERVICE_LOST_SANDBOX.test(message) || SERVICE_STOPPED_SANDBOX.test(message);
}

function noSandboxAnswer(): { ok: false; message: string; failure: "failed" } {
  return { ok: false, message: "The run has no sandbox: the host has no sandbox service (SANDBOX_URL, SANDBOX_TOKEN), or the run's owner is not known yet.", failure: "failed" };
}
