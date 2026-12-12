import type Docker from "dockerode";
import { WORKSPACE, type SandboxInfo, type SandboxWorktree } from "@powerloom/sandbox";
import { ContainerFileStore } from "../files/ContainerFileStore";
import { FileEditor } from "../files/FileEditor";
import type { PackagesVolume } from "../models/PackagesVolume";
import type { SandboxConfig } from "../models/SandboxConfig";
import { SessionRegistry } from "../sessions/SessionRegistry";
import { CommandRunner } from "./CommandRunner";
import { ContainerExec } from "./ContainerExec";
import { CopiedFiles } from "../files/CopiedFiles";
import { DiskWatch } from "./DiskWatch";
import { FileExport } from "./FileExport";
import { PackageRestore } from "./PackageRestore";
import { RepoImporter } from "./RepoImporter";
import type { RestoreQueue } from "./RestoreQueue";

// One run's sandbox: its container, and what works on it.
export class Sandbox {
  readonly commands: CommandRunner;
  readonly files: FileEditor;
  readonly repos: RepoImporter;
  readonly packages: PackageRestore;
  readonly exports: FileExport;
  readonly copies: CopiedFiles;
  private readonly closing = new AbortController();

  constructor(
    readonly info: SandboxInfo,
    readonly containerId: string,
    readonly packagesVolume: PackagesVolume,
    docker: Docker,
    config: SandboxConfig,
    restores: RestoreQueue,
    readonly worktree: SandboxWorktree | null = null,
    stopForDisk: (reason: string) => Promise<void> = async () => undefined,
  ) {
    const exec = new ContainerExec(docker, containerId);
    const folders = worktree ? [WORKSPACE, worktree.path] : [WORKSPACE];

    this.commands = new CommandRunner(exec, new DiskWatch(exec, config.diskMb, [WORKSPACE], worktree ? [worktree.path, worktree.runRepo] : []), new SessionRegistry(config.maxSessions), config.maxCommandMs, folders, worktree?.path ?? null, stopForDisk);
    this.files = new FileEditor(new ContainerFileStore(exec), folders);
    this.repos = new RepoImporter(exec);
    this.exports = new FileExport(exec);
    this.copies = new CopiedFiles(exec);
    this.packages = new PackageRestore(docker, config, restores, packagesVolume.name);
  }

  get isExpired(): boolean {
    return Date.parse(this.info.expiresAt) <= Date.now();
  }

  /** Aborts when the sandbox is removed: what was started for it (a restore, queued or running) ends with it. */
  get signal(): AbortSignal {
    return this.closing.signal;
  }

  abortWork(): void {
    this.closing.abort();
  }
}
