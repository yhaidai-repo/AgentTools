import { shellQuote, type ShellHost, type ShellHostCall, type ShellRouted } from "@agenttools/runtime";
import { WORKSPACE, type BackgroundStarted, type CommandResult } from "@powerloom/sandbox";
import { exitCodeOf } from "./buildRunLog";
import { folderInMount } from "./mountedFolder";
import type { RunSandboxHandle } from "./RunSandboxHandle";

const DEFAULT_TIMEOUT_MS = 120_000;
const MAX_TIMEOUT_MS = 600_000;
const BACKGROUND_YIELD_MS = 1_500;
const BACKGROUND_MAX_CHARS = 4_000;
const NOT_RUN_EXIT_CODE = 1;
const NESTED_LOOK_TIMEOUT_MS = 60_000;
const NESTED_LISTED = 20;

/** Every shell command of a run, in the run's sandbox container (a user without rights, no secrets, no network), with the run's worktree
 *  mounted at the runner's own paths, so a path an agent prints is the path it can use. This is the run's ShellHost: the runner's
 *  own shell is never used. A sandbox that cannot be reached throws, and the hook denies the call. `env`: the run's commit identity and
 *  GSD settings, the only variables a call gets besides the sandbox's own. */
export class SandboxShell implements ShellHost {
  // The commands the run has made so far, and the answer of the last look for nested .claude folders with the count it was made at.
  private commands = 0;
  private found: { at: number; folders: string[] } | null = null;

  constructor(private readonly handle: RunSandboxHandle, private readonly env: Record<string, string> = {}) {}

  // The sandbox opens first: where the worktree is mounted decides the folder the call starts in.
  async run(call: ShellHostCall): Promise<ShellRouted> {
    this.commands += 1;

    const opened = await this.handle.ensureOpen();

    if (!opened.ok) {
      throw new Error(opened.message);
    }

    return call.background ? this.startBackground(call) : this.runToEnd(call);
  }

  /** The `.claude` and `.codex` entries (folders, files, links, inside a nested `.git` too) the run's commands left below the worktree's root (the top-level ones are the runner's). Looked for again only after a
   *  command has run since the last look; a sandbox without a mounted worktree has none. A failed look throws, and the skill or sub-agent waits. */
  async nestedCustomizations(): Promise<string[]> {
    const root = this.handle.mounted?.path;

    if (root === undefined) {
      return [];
    }

    if (this.found?.at !== this.commands) {
      this.found = { at: this.commands, folders: await this.lookFor(root) };
    }

    return this.found.folders;
  }

  /** Ends whatever the run's commands left running, before the runner reads the worktree's files. */
  quiesce(): Promise<void> {
    return this.handle.quiesce();
  }

  private async runToEnd(call: ShellHostCall): Promise<ShellRouted> {
    const stop = this.stopOnAbort(call);

    try {
      const answer = await this.handle.run({ command: call.command, cwd: this.folderFor(call.cwd), timeoutMs: timeoutOf(call), callId: callIdOf(call), env: this.env }, call.signal);

      if (!answer.ok) {
        throw new Error(answer.message);
      }

      return { exitCode: exitCodeOf(answer.value), output: outputOf(answer.value), ...this.folderAfter(answer.value) };
    } finally {
      stop();
    }
  }

  private async lookFor(root: string): Promise<string[]> {
    const quoted = shellQuote(root);
    const find = `find ${quoted} \\( -path ${quoted}/.git -o -path ${quoted}/.claude -o -path ${quoted}/.codex \\) -prune -o \\( -iname .claude -o -iname .codex \\) -print 2>/dev/null | head -n ${NESTED_LISTED}`;
    const answer = await this.handle.run({ command: find, cwd: root, timeoutMs: NESTED_LOOK_TIMEOUT_MS });

    if (!answer.ok) {
      throw new Error(answer.message);
    }

    return answer.value.output.split("\n").map((line) => line.trim()).filter((line) => line !== "");
  }

  private async startBackground(call: ShellHostCall): Promise<ShellRouted> {
    const answer = await this.handle.startBackground({ command: call.command, cwd: this.folderFor(call.cwd), env: this.env, yieldMs: BACKGROUND_YIELD_MS, maxChars: BACKGROUND_MAX_CHARS });

    if (!answer.ok) {
      throw new Error(answer.message);
    }

    return { exitCode: answer.value.running ? 0 : answer.value.exitCode ?? NOT_RUN_EXIT_CODE, output: backgroundText(answer.value) };
  }

  // The run's abort stops the call in the sandbox, not only the wait for it.
  private stopOnAbort(call: ShellHostCall): () => void {
    if (call.signal?.aborted) {
      throw new Error("the run was stopped");
    }

    const cancel = () => void this.handle.cancel(callIdOf(call));

    call.signal?.addEventListener("abort", cancel, { once: true });

    return () => call.signal?.removeEventListener("abort", cancel);
  }

  // The shell's folder when it is in the mounted worktree, else the worktree's root; a run without a worktree starts in /workspace.
  private folderFor(cwd: string): string {
    const root = this.handle.mounted?.path;

    return root === undefined ? WORKSPACE : folderInMount(root, cwd);
  }

  // The next call starts where this one ended, as long as that is inside the worktree (or /workspace).
  private folderAfter(result: CommandResult): { folder?: string } {
    const root = this.handle.mounted?.path ?? WORKSPACE;

    return result.folder && isInside(root, result.folder) ? { folder: result.folder } : {};
  }
}

function timeoutOf(call: ShellHostCall): number {
  return Math.min(call.timeoutMs ?? DEFAULT_TIMEOUT_MS, MAX_TIMEOUT_MS);
}

// A call's name in the sandbox: the tool call's id, which is letters, digits and underscores.
function callIdOf(call: ShellHostCall): string {
  return call.callId.replace(/[^A-Za-z0-9_-]+/g, "_").slice(0, 64);
}

function outputOf(result: CommandResult): string {
  const seconds = (result.durationMs / 1000).toFixed(1);

  return result.timedOut ? `${result.output}\n[Timed out after ${seconds} s and was killed.]` : result.output;
}

function backgroundText(started: BackgroundStarted): string {
  const state = started.running ? "is running" : `ended with exit code ${started.exitCode ?? "unknown"}`;
  const lines = [
    `Started in your sandbox as background process ${started.sessionId}; it ${state}. It keeps running after this call until you stop it or your run ends.`,
    `Its output is kept in ${started.outputFile}: read the latest with \`tail -n 50 ${started.outputFile}\`.`,
    `Stop it, and everything it started, with \`kill -- -$(cat ${started.pgidFile})\`.`,
  ];

  return started.output ? `${lines.join("\n")}\nFirst output:\n${started.output}` : lines.join("\n");
}

function isInside(root: string, path: string): boolean {
  return path === root || path.startsWith(`${root}/`);
}
