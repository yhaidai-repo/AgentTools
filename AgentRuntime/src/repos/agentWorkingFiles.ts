import { isControlPath } from "../adapters/claude/controlPaths";

// What a run keeps in its worktree that is not part of any change (plan AB stage 2): GSD's planning folder, the `.claude/`
// install (hooks, settings, skills), Codex's folder and the run's own scratch. They stay on disk, where the run's tools need
// them, and never reach git history: the repo cache excludes them (excludeAgentFiles) and every commit is checked (this file's
// rule, used by RepoCache.commitAll and the worktree shell's commit check).
export const AGENT_WORKING_FOLDERS = [".planning", ".claude", ".codex", ".agents", ".powerloom"];

const SHOWN = 8;

/** Whether a repo-relative path is one of the run's working files: inside one of its folders at the root, or a control file
 *  (git's own files, settings, hooks) at any depth. */
export function isAgentWorkingPath(path: string): boolean {
  const normal = path.replace(/\\/g, "/").replace(/^(?:\.\/)+/, "");
  const [first = ""] = normal.split("/");
  const folder = first.replace(/[. ]+$/, "").toLowerCase();

  return AGENT_WORKING_FOLDERS.includes(folder) || isControlPath(normal);
}

/** The paths that are working files, as given. */
export function agentWorkingPathsIn(paths: string[]): string[] {
  return paths.filter(isAgentWorkingPath);
}

/** Why a commit of these paths is refused, readable by the agent that asked for it; null when none is a working file. */
export function agentFilesRefusal(paths: string[]): string | null {
  const found = agentWorkingPathsIn(paths);

  if (found.length === 0) {
    return null;
  }

  const are = found.length === 1 ? "is an agent working file" : "are agent working files";

  return `The commit was refused: ${listOf(found)} ${are} (GSD's .planning/, the .claude/ install, Codex's folder, the run's scratch), not part of the change. Take ${found.length === 1 ? "it" : "them"} out of the commit (git restore --staged <path>; the files stay on disk) and commit again.`;
}

/** Why a branch can't be handed over: its commits add working files. They are in its history, so they come out of the commits. */
export function branchFilesRefusal(found: string[]): string {
  return `The branch was not handed over: its commits add ${listOf(found)}, agent working files (GSD's .planning/, the .claude/ install, Codex's folder, the run's scratch) that are not part of the change. Take them out of the branch's history (git rm --cached <path>, then amend or rebase the commit that added them; the files stay on disk) and hand it over again.`;
}

function listOf(paths: string[]): string {
  const shown = paths.slice(0, SHOWN).join(", ");

  return paths.length > SHOWN ? `${shown} and ${paths.length - SHOWN} more` : shown;
}
