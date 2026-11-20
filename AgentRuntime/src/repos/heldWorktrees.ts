import { readdir } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import type { HeldWorktree } from "../models/HeldWorktree";

type GitIn = (args: string[], cwd: string, needsAuth?: boolean) => Promise<string>;

/** The locked worktrees of every cached clone under `root` (the clones are its folders that are not dot folders). */
export async function listHeldWorktrees(root: string, git: GitIn): Promise<HeldWorktree[]> {
  const entries = await readdir(root, { withFileTypes: true }).catch(() => []);
  const clones = entries.filter((entry) => entry.isDirectory() && !entry.name.startsWith("."));
  const held: HeldWorktree[][] = [];

  for (const clone of clones) {
    held.push(await heldIn(join(root, clone.name), git));
  }

  return held.flat();
}

async function heldIn(clone: string, git: GitIn): Promise<HeldWorktree[]> {
  const listing = await git(["worktree", "list", "--porcelain"], clone).catch(() => "");

  return listing.split(/\r?\n\r?\n/).flatMap(heldOf);
}

function heldOf(block: string): HeldWorktree[] {
  const lines = block.split(/\r?\n/);
  const path = lines.find((line) => line.startsWith("worktree "))?.slice("worktree ".length);
  const lock = lines.find((line) => line === "locked" || line.startsWith("locked "));

  return path && lock !== undefined ? [{ path: resolve(path), reason: lock.slice("locked".length).trim() }] : [];
}

/** What a worktree holds that only the person has: uncommitted changes, or commits no remote has. Null when there is none. A branch merged into the repo's base is saved; any
 *  other is checked against the remote after fetching it (the cache's clone is single-branch, so a pushed branch has no remote ref until it is fetched): a failed fetch,
 *  or a branch the remote no longer has that is not merged (a squash merge looks like that), is not clean. */
export async function unsavedWorkOf(git: GitIn, path: string): Promise<string | null> {
  if ((await git(["status", "--porcelain"], path)).trim() !== "") {
    return "it has uncommitted changes";
  }

  if (await isMergedIntoBase(git, path)) {
    return null;
  }

  const branch = (await git(["rev-parse", "--abbrev-ref", "HEAD"], path)).trim();
  const fetchFailure = await fetchFailureOf(git, path, branch);

  return fetchFailure ?? unpushedReason(await git(["rev-list", "--count", "HEAD", "--not", "--remotes"], path));
}

// The base is the branch the cached clone itself has checked out (its default branch: a single-branch clone sets no origin/HEAD). Its remote ref is refreshed first
// (best effort): a sweep does not acquire the repo, so the clone's copy may be old.
async function isMergedIntoBase(git: GitIn, path: string): Promise<boolean> {
  const base = await baseRefOf(git, path);

  if (base === null) {
    return false;
  }

  await git(["fetch", "origin", `+refs/heads/${base.branch}:${base.ref}`], path, true).catch(() => "");

  return git(["merge-base", "--is-ancestor", "HEAD", base.ref], path).then(() => true, () => false);
}

async function baseRefOf(git: GitIn, path: string): Promise<{ branch: string; ref: string } | null> {
  try {
    const common = resolve(path, (await git(["rev-parse", "--git-common-dir"], path)).trim());
    const branch = (await git(["symbolic-ref", "--quiet", "--short", "HEAD"], dirname(common))).trim();

    return branch === "" ? null : { branch, ref: `refs/remotes/origin/${branch}` };
  } catch {
    return null;
  }
}

async function fetchFailureOf(git: GitIn, path: string, branch: string): Promise<string | null> {
  if (branch === "HEAD") {
    return "it is not on a branch";
  }

  try {
    await git(["fetch", "origin", `+refs/heads/${branch}:refs/remotes/origin/${branch}`], path, true);

    return null;
  } catch (error) {
    return `its branch ${branch} could not be fetched from the remote and is not merged (${(error as Error).message.split(/\r?\n/)[0]})`;
  }
}

function unpushedReason(count: string): string | null {
  const text = count.trim();

  if (!/^\d+$/.test(text)) {
    return `its unpushed commits could not be counted (git said "${text}")`;
  }

  return Number(text) > 0 ? `it has ${text} commit(s) that no remote has` : null;
}
