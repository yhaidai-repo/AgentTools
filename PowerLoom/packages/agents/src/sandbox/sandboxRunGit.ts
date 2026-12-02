import { shellQuote } from "@agenttools/runtime";
import type { RunGit } from "../implementation/models/RunGit";
import type { RunSandboxHandle } from "./RunSandboxHandle";

const GIT_TIMEOUT_MS = 60_000;

/** `git` of the run's own git dir in its sandbox: a run whose sandbox mounts its worktree commits there, and the runner never runs git in it
 *  (RunRepos), so the runner's git still sees the branch at the tip the run started at. The git dir is named explicitly, as RunBundler does.
 *  A cut-off answer is an error: a list of files that stops half way would let a gate pass. */
export function sandboxRunGit(handle: Pick<RunSandboxHandle, "run">, worktree: { path: string; runRepo: string }): RunGit {
  return async (args) => {
    const command = `git --git-dir=${shellQuote(worktree.runRepo)} ${args.map(shellQuote).join(" ")}`;
    const answer = await handle.run({ command, cwd: worktree.path, timeoutMs: GIT_TIMEOUT_MS, plain: true });

    if (!answer.ok) {
      throw new Error(answer.message);
    }

    if (answer.value.exitCode !== 0) {
      throw new Error(`git ${args[0]} of the run's commits failed in the sandbox (exit code ${answer.value.exitCode ?? "timeout"}): ${answer.value.output.slice(0, 300)}`);
    }

    if (answer.value.truncated) {
      throw new Error(`git ${args[0]} of the run's commits was cut off in the sandbox: its answer is longer than the sandbox returns`);
    }

    return answer.value.output;
  };
}
