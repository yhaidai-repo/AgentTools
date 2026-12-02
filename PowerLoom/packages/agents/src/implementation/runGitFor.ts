import type { AgentDeps } from "../models/AgentDeps";
import { sandboxRunGit } from "../sandbox/sandboxRunGit";
import type { RunGit } from "./models/RunGit";

/** Where the history of the run's own commits in `worktree` is read: its sandbox while the run commits in a git dir of its own there; null (the
 *  runner's git) for a worktree without one. */
export function runGitFor(deps: Pick<AgentDeps, "runSandbox" | "runWorktree">, worktree: string): RunGit | null {
  const current = deps.runWorktree?.current;

  if (!deps.runSandbox || !current?.runRepo || current.path !== worktree) {
    return null;
  }

  return sandboxRunGit(deps.runSandbox, { path: current.path, runRepo: current.runRepo });
}
