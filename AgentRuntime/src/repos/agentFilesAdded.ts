import { agentWorkingPathsIn } from "./agentWorkingFiles";
import { git } from "./git";
import type { GitHistoryReader } from "../models/GitHistoryReader";

// The check that counts: what a commit or a branch adds, read from git's own answer, whatever commands made it. A file the
// repo already tracks is never a refusal, even one under `.claude/` (a repo may keep Claude notes there); only files added
// to the tree are looked at.

const ADDED = ["--name-only", "--diff-filter=A", "--no-renames", "-z"];

/** The working files the staged changes of a worktree add to the tree. */
export async function agentFilesStaged(worktree: string): Promise<string[]> {
  return agentWorkingPathsIn(await names(["diff", "--cached", ...ADDED], inWorktree(worktree)));
}

/** The working files the branch's commits since `base` (a ref, e.g. `origin/main`) add to the tree: what the branch adds as a
 *  whole and what each of its commits adds, so a file added in one commit and removed in the next is found too. A file that
 *  `base` already has is not one. `history`: where the branch's commits are read, when the worktree's own git doesn't hold
 *  them (a run that commits in a git dir of its own); `base` is still read from the worktree. */
export async function agentFilesOnBranch(worktree: string, base: string, history: GitHistoryReader = inWorktree(worktree)): Promise<string[]> {
  const range = `${base}..HEAD`;
  const asWhole = await names(["diff", ...ADDED, range], history);
  const perCommit = await names(["log", "--format=", ...ADDED, range], history);
  const found = agentWorkingPathsIn([...new Set([...asWhole, ...perCommit])]);
  const isNew = await Promise.all(found.map(async (path) => !(await baseHas(worktree, base, path))));

  return found.filter((_, index) => isNew[index]);
}

async function baseHas(worktree: string, base: string, path: string): Promise<boolean> {
  try {
    await git(["cat-file", "-e", `${base}:${path}`], worktree);

    return true;
  } catch {
    return false;
  }
}

function inWorktree(worktree: string): GitHistoryReader {
  return (args) => git(args, worktree);
}

async function names(args: string[], history: GitHistoryReader): Promise<string[]> {
  return (await history(args)).split("\0").filter((name) => name !== "");
}
