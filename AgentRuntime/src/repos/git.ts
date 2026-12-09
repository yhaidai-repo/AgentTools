import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { NO_DIFF_PROGRAMS, RUNNER_GIT_CONFIG } from "../shell/runnerGitConfig";
import { guardedRepoEnv } from "./repoGuards";
import { exitCodeOf, GitCommandError } from "./GitCommandError";
import { withGitNetworkRetry } from "./gitNetworkRetry";
import type { GitRetryPolicy } from "../models/GitRetryPolicy";

const run = promisify(execFile);
const MAX_OUTPUT = 20 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 15 * 60_000;

// git without a shell: arguments are passed as-is, so paths and queries can't inject commands.
// Never interactive (no credential prompt can hang it), never runs a program named in a repo's config or attributes (hooks,
// file-system monitor, textconv, credential and signing helpers: the repo's shared config can be written by an agent's
// git, and these would run with the runner's whole environment; see RUNNER_GIT_CONFIG), and killed after `timeoutMs`
// with a clear error. `config`:
// `key=value` settings for this command only (e.g. a sign-in header), never stored and left out of error messages.
// `retry`: for a command that reaches a remote, tried again on a transient network failure (withGitNetworkRetry); null = tried once.
export async function git(args: string[], cwd?: string, config: string[] = [], timeoutMs = DEFAULT_TIMEOUT_MS, env: Record<string, string> = {}, retry: GitRetryPolicy | null = null): Promise<string> {
  const runOnce = () => gitOnce(args, cwd, config, timeoutMs, env);

  return retry ? withGitNetworkRetry(runOnce, `git ${args[0]}`, retry) : runOnce();
}

async function gitOnce(args: string[], cwd: string | undefined, config: string[], timeoutMs: number, env: Record<string, string>): Promise<string> {
  const settings = [...RUNNER_GIT_CONFIG, ...config].flatMap((setting) => ["-c", setting]);
  const repoEnv = await guardedRepoEnv(cwd);

  try {
    const { stdout } = await run("git", [...settings, ...withoutDiffPrograms(args)], { cwd, maxBuffer: MAX_OUTPUT, timeout: timeoutMs, env: { ...process.env, GIT_TERMINAL_PROMPT: "0", ...env, ...repoEnv } });

    return stdout;
  } catch (error) {
    throw commandError(args, error, timeoutMs);
  }
}

function commandError(args: string[], error: unknown, timeoutMs: number): GitCommandError {
  const failure = error as { killed?: boolean; stderr?: string; code?: unknown };
  const exitCode = typeof failure.code === "number" ? failure.code : null;

  return new GitCommandError(describeFailure(args, error, timeoutMs), failure.stderr ?? "", failure.killed === true, exitCode);
}

// A diff, log or show may run the textconv or external diff program a repo's config or attributes name.
function withoutDiffPrograms(args: string[]): string[] {
  const [subcommand, ...rest] = args;

  return ["diff", "log", "show"].includes(subcommand) ? [subcommand, ...NO_DIFF_PROGRAMS, ...rest] : args;
}

export async function gitOrEmpty(args: string[], cwd?: string): Promise<string> {
  try {
    return await git(args, cwd);
  } catch (error) {
    // git grep exits with 1 when nothing matches.
    if (exitCodeOf(error) === 1) {
      return "";
    }

    throw error;
  }
}

function describeFailure(args: string[], error: unknown, timeoutMs: number): string {
  const failure = error as { killed?: boolean; signal?: string; code?: number; stderr?: string };
  const command = `git ${args.filter((arg) => !arg.startsWith("http.extraHeader")).join(" ")}`;

  if (failure.killed) {
    return `${command}: timed out after ${Math.round(timeoutMs / 60_000)} min`;
  }

  return `${command}: exit code ${failure.code ?? failure.signal ?? "?"}: ${(failure.stderr ?? String(error)).trim().slice(0, 500)}`;
}
