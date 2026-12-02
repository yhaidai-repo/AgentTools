import type { AgentDeps } from "../models/AgentDeps";
import { sandboxRunCommitFiles } from "../sandbox/sandboxRunCommitFiles";
import type { RunCommitFiles } from "./models/RunCommitFiles";

/** Where the files of the run's own commits in `worktree` are listed: its sandbox while the run commits in a git dir of its own there; null (the
 *  runner's git) for a worktree without one. */
export function runCommitFilesFor(deps: Pick<AgentDeps, "runSandbox" | "runWorktree">, worktree: string): RunCommitFiles | null {
  const current = deps.runWorktree?.current;

  if (!deps.runSandbox || !current?.runRepo || current.path !== worktree) {
    return null;
  }

  return sandboxRunCommitFiles(deps.runSandbox, { path: current.path, runRepo: current.runRepo });
}
