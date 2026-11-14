import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { isFile, setWritable } from "./fileModes";

const SETTINGS_FILE = /^settings.*\.json$/i;

// A read-only mode is a speed bump, not a protection: it keeps out a process that writes the file in place (`git merge-file`,
// `git log --output`, a redirect) but not one that replaces it (git's lock-file-and-rename writers such as `git bundle create`
// or `git config`, a checkout of a committed file), and it never stops the root user, which the agent-runner container is.
// What keeps a run's git from running anything is elsewhere: the agent's sandbox (its shell runs there, not in the runner),
// the runner's git settings (RUNNER_GIT_CONFIG) and the shared config's snapshot (CommonConfigGuard). The lock stays because
// it still stops an in-place write by a process that is not root.

// What decides what a run's own processes execute, in the worktree: Claude Code's settings and hooks, GSD's installed tool,
// Codex's folder and the pointer to the worktree's git dir. Per worktree, and a worktree has one run at a time.
async function worktreePaths(worktree: string): Promise<string[]> {
  const claude = join(worktree, ".claude");
  const settings = (await namesIn(claude)).filter((name) => SETTINGS_FILE.test(name));
  const pointer = join(worktree, ".git");

  return [
    ...settings.map((name) => join(claude, name)),
    join(claude, "hooks"),
    join(claude, "gsd-core"),
    join(worktree, ".codex"),
    join(worktree, ".agents"),
    ...((await isFile(pointer)) ? [pointer] : []),
  ];
}

// The cached repo's own hooks and config, shared by every worktree of the repo. The checkout's `.git` is used as it is: a
// worktree's `.git` file, which a run can rewrite, is never followed here.
function repoPaths(checkout: string): string[] {
  return [join(checkout, ".git", "hooks"), join(checkout, ".git", "config")];
}

/** Makes the worktree's control files read-only. Call it when the runner has finished preparing the worktree. Locking
 *  again is harmless. */
export async function lockControlFiles(worktree: string): Promise<void> {
  await setAll(await worktreePaths(worktree), false);
}

/** Makes a cached clone's hooks and config read-only, once it is cloned. The runs that share the repo never unlock them. */
export async function lockRepoControlFiles(checkout: string): Promise<void> {
  await setAll(repoPaths(checkout), false);
}

/** Gives the owner write access to the worktree's control files back, for the runner's own writes (a GSD install, a
 *  removal). */
export async function unlockControlFiles(worktree: string): Promise<void> {
  await setAll(await worktreePaths(worktree), true);
}

/** Gives write access back to the repo's hooks and config, for removing a cached clone. */
export async function unlockRepoControlFiles(checkout: string): Promise<void> {
  await setAll(repoPaths(checkout), true);
}

async function setAll(paths: string[], writable: boolean): Promise<void> {
  for (const path of paths) {
    await setWritable(path, writable);
  }
}

async function namesIn(folder: string): Promise<string[]> {
  try {
    return await readdir(folder);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return [];
    }

    throw error;
  }
}
