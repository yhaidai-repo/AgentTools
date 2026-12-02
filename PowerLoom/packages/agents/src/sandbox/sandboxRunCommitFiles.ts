import { shellQuote } from "@agenttools/runtime";
import type { RunCommitFiles } from "../implementation/models/RunCommitFiles";
import type { RunSandboxHandle } from "./RunSandboxHandle";

const LOG_TIMEOUT_MS = 60_000;

/** `git log` of the run's own git dir in its sandbox: a run whose sandbox mounts its worktree commits there, and the runner never runs git in it
 *  (RunRepos), so the runner's git still sees the branch at the tip the run started at. The git dir is named explicitly, as RunBundler does. */
export function sandboxRunCommitFiles(handle: Pick<RunSandboxHandle, "run">, worktree: { path: string; runRepo: string }): RunCommitFiles {
  return async (baseCommit) => {
    const command = `git --git-dir=${shellQuote(worktree.runRepo)} -c core.quotepath=off log --format= --name-only ${shellQuote(`${baseCommit}..HEAD`)}`;
    const answer = await handle.run({ command, cwd: worktree.path, timeoutMs: LOG_TIMEOUT_MS, plain: true });

    if (!answer.ok) {
      throw new Error(answer.message);
    }

    if (answer.value.exitCode !== 0) {
      throw new Error(`git log of the run's commits failed in the sandbox (exit code ${answer.value.exitCode ?? "timeout"}): ${answer.value.output.slice(0, 300)}`);
    }

    return answer.value.output;
  };
}
