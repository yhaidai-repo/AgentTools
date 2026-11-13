import { lstat } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import type { RepoGitDirs } from "../models/RepoGitDirs";
import type { CommonConfigGuard } from "./CommonConfigGuard";
import { RepoGuardError } from "./RepoGuardError";

const guards: CommonConfigGuard[] = [];

/** Makes every `git()` call in a cached repo or one of its worktrees go through `guard`. A repo cache registers its own. */
export function guardRepos(guard: CommonConfigGuard): void {
  guards.push(guard);
}

/** The variables that keep a `git()` call in `folder` on the cache's own git dirs, after the shared config has been checked.
 *  Nothing when no cache has registered. A `.git` (a file or a folder, in the folder or above it) that is not one of a cache's
 *  own is refused: a run can write a `.git` file, or make a folder of its own with `git init` in a worktree it removed, and the
 *  runner's git would act on that repo's config. A folder with no `.git` at all is refused too: git would look for a bare repo
 *  there, which a run can write file by file. */
export async function guardedRepoEnv(folder: string | undefined): Promise<Record<string, string>> {
  if (!folder || guards.length === 0) {
    return {};
  }

  const top = await repoTop(resolve(folder));

  if (top === null) {
    throw new RepoGuardError(`${folder} is in no git repo (its .git is missing); the runner's git does not run there.`);
  }

  const dirs = await locatedByAGuard(top);

  if (!dirs) {
    throw new RepoGuardError(`${top} has a .git that is not one of a cached repo's; the runner's git does not use it.`);
  }

  return dirs.env;
}

async function locatedByAGuard(top: string): Promise<RepoGitDirs | null> {
  const located = await Promise.all(guards.map(async (guard) => ({ guard, dirs: await guard.locate(top) })));
  const hit = located.find((entry) => entry.dirs !== null);

  await hit?.guard.verify(hit.dirs?.commonDir ?? "");

  return hit?.dirs ?? null;
}

// The folder whose `.git` git would find, walking up from `folder`: git itself does that for a call made in a subfolder.
async function repoTop(folder: string): Promise<string | null> {
  if (await exists(join(folder, ".git"))) {
    return folder;
  }

  const parent = dirname(folder);

  return parent === folder ? null : repoTop(parent);
}

async function exists(path: string): Promise<boolean> {
  try {
    await lstat(path);

    return true;
  } catch {
    return false;
  }
}
