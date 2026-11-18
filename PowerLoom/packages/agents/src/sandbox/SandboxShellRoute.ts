import type { ShellRoute, ShellRouted } from "@agenttools/runtime";
import type { CommandResult, SandboxAnswer } from "@powerloom/sandbox";
import type { OutsideToolResult } from "../models/OutsideToolResult";
import { recordOutsideCall } from "../outsideAccess";
import { isSandboxBuildCommand, withOwnExitCode } from "./buildRouting";
import { exitCodeOf, recordBuildRun } from "./buildRunLog";
import type { RoutedBuild } from "./models/RoutedBuild";
import type { RunWorktree } from "./models/RunWorktree";
import type { SandboxRouteParts } from "./models/SandboxRouteParts";
import { failureDigestCommand, routedText } from "./routedOutput";
import { sandboxFolderOf, withSandboxPaths } from "./routedPaths";
import { folderInMount } from "./mountedFolder";
import { siblingFolders } from "./repoSetupLookup";
import { resourceOf } from "./sandboxResults";
import { withUntrustedNote } from "./untrustedNote";

// A build may run as long as the sandbox lets a command run; a shorter timeout from the call is raised to this.
const ROUTED_TIMEOUT_MS = 600_000;
const DIGEST_TIMEOUT_MS = 60_000;
const REQUEST_CHARS = 500;
const FAILED_EXIT_CODE = 1;

// The worktree shell's builds and tests, run in the run's sandbox (user decision 2026-10-29): GSD's executors and
// verifier are sub-agents with only the shell, so a build or test command they give (buildRouting) runs on a fresh
// sync of the worktree and comes back as the shell's result, failure lines included. One at a time: a sync replaces the
// repo's folder, which a build running beside it would lose. The first one opens the sandbox and restores the repo's
// packages when nothing has yet. Each one, run or not, goes to the run's build log.
export class SandboxShellRoute implements ShellRoute {
  private turn: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly parts: SandboxRouteParts,
    private readonly buildCommands: string[],
  ) {}

  run(command: string, cwd: string, timeoutMs: number | null): Promise<ShellRouted | null> {
    const worktree = this.parts.worktree.current;

    if (!worktree || !isSandboxBuildCommand(command, this.buildCommands)) {
      return Promise.resolve(null);
    }

    return this.inTurn(() => this.loggedBuild(worktree, command, cwd, timeoutMs));
  }

  private async loggedBuild(worktree: RunWorktree, command: string, cwd: string, timeoutMs: number | null): Promise<ShellRouted> {
    const routed = await this.runInSandbox(worktree, command, cwd, timeoutMs);

    recordBuildRun(this.parts.log, command, routed.ran ? routed.exitCode : null, routed.problem);

    return { exitCode: routed.exitCode, output: routed.output };
  }

  private inTurn<T>(step: () => Promise<T>): Promise<T> {
    const next = this.turn.catch(() => undefined).then(step);

    this.turn = next;

    return next;
  }

  private async runInSandbox(worktree: RunWorktree, command: string, cwd: string, timeoutMs: number | null): Promise<RoutedBuild> {
    const ready = await this.freshCopy(worktree);

    if (!ready.ok) {
      return notRun(ready.reason);
    }

    const place = this.placeOf(worktree, command, cwd);
    const answer = await this.loggedRun(place.command, place.folder, Math.max(timeoutMs ?? 0, ROUTED_TIMEOUT_MS));

    if (!answer.ok) {
      return notRun(answer.message);
    }

    const output = withUntrustedNote(this.parts.sandbox, routedText(place.folder, answer.value, ready.notes, await this.failureDigest(answer.value), place.isLive));

    return { ran: true, exitCode: exitCodeOf(answer.value), output, problem: ready.notes.join(" ") || null };
  }

  // A mounted worktree is the sandbox's own: the command runs where the shell is, as it is. Without a mount the repo is a copy
  // in /workspace, and the worktree's paths are turned into the copy's.
  private placeOf(worktree: RunWorktree, command: string, cwd: string): { command: string; folder: string; isLive: boolean } {
    if (this.isLive(worktree)) {
      return { command: withOwnExitCode(command), folder: folderInMount(worktree.path, cwd), isLive: true };
    }

    const repoFolder = `${this.parts.sandbox.info!.workspace}/${worktree.repo}`;

    return { command: withOwnExitCode(withSandboxPaths(command, worktree.path, repoFolder)), folder: sandboxFolderOf(worktree.path, cwd, repoFolder), isLive: false };
  }

  // Builds run in the mounted worktree as it is, unless its repo has sibling repos: those sit beside a copy of it (siblingCopies), where its solutions find them.
  private isLive(worktree: RunWorktree): boolean {
    return this.parts.handle.mounted !== null && siblingFolders(this.parts.access, worktree.repo).length === 0;
  }

  // The sandbox with the worktree's current files: opened (which copies them) or synced, and its packages restored once.
  private async freshCopy(worktree: RunWorktree): Promise<{ ok: true; notes: string[] } | { ok: false; reason: string }> {
    const { tools, sandbox } = this.parts;
    const isOpen = sandbox.info !== null && sandbox.repos.includes(worktree.repo);
    // A worktree that is mounted and has no sibling repos needs no sync: the sandbox sees its files as they are.
    const copied = isOpen ? (this.isLive(worktree) ? { isError: false, text: "" } : await tools.sync.handler({})) : await tools.open.handler({ repos: [worktree.repo] });

    if (copied.isError) {
      return { ok: false, reason: copied.text };
    }

    return { ok: true, notes: await this.restoreOnce(worktree.repo) };
  }

  // A failed restore doesn't stop the build: the vault's cache may hold the packages already, and the build says what's
  // missing. Only the first lines of the restore's answer go into the note.
  private async restoreOnce(repo: string): Promise<string[]> {
    if (this.parts.sandbox.restored.includes(repo)) {
      return [];
    }

    const restored = await this.parts.tools.restore.handler({ repo });

    return restored.isError ? [`The package restore before it did not fully succeed: ${restored.text.split("\n").slice(0, 3).join(" ")}`] : [];
  }

  // Every sandbox call goes to the data access log, as run_command's do.
  private async loggedRun(command: string, cwd: string, timeoutMs: number, isRunners = false): Promise<SandboxAnswer<CommandResult>> {
    const { access, sandbox, outside, context } = this.parts;
    const startedAt = new Date();
    const answer = await this.parts.handle.calls.track(timeoutMs, () => access.client.run(sandbox.info!.id, { command, cwd, timeoutMs, ...(isRunners ? { plain: true } : {}) }));
    const result: OutsideToolResult = answer.ok ? { text: answer.value.output, truncated: answer.value.truncated } : { text: answer.message, isError: true };

    await recordOutsideCall(outside, context, { tool: "run_command", resource: resourceOf(access, sandbox, cwd), request: command.slice(0, REQUEST_CHARS), result, startedAt });

    return answer;
  }

  // A failed command whose output was cut gets its failure lines from the whole output, so a verifier sees every one.
  private async failureDigest(result: CommandResult): Promise<string | null> {
    if (!result.truncated || result.exitCode === 0) {
      return null;
    }

    const digest = await this.loggedRun(failureDigestCommand(result.outputFile), this.parts.sandbox.info!.workspace, DIGEST_TIMEOUT_MS, true);

    return digest.ok && digest.value.output.trim().length > 0 ? digest.value.output : null;
  }
}

function notRun(reason: string): RoutedBuild {
  return { ran: false, exitCode: FAILED_EXIT_CODE, output: `The build or test could not run in the run's sandbox: ${reason}`, problem: reason };
}
