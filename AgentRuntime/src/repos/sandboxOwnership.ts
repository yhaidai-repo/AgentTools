import { execFile } from "node:child_process";
import { lstat, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { ensureWorktreeFolder, writeWorktreeText } from "./worktreeFs";

const run = promisify(execFile);

/** The user the run's sandbox and its Claude CLI run as (the sandbox image's `sandbox` user). The runner itself stays root. */
export const SANDBOX_UID = 1000;
export const SANDBOX_GID = 1000;

// What decides what the run's processes execute stays root-owned and is mounted read-only into the sandbox: the folders of
// Claude's and Codex's settings and tools, and the worktree's pointer to its git dir.
const CONTROL_FOLDERS = [".claude", ".codex", ".agents"];
const POINTER_FILE = ".git";
const READ_ONLY_IN_RUN_REPO = ["config", "hooks"];
const IGNORE_ALL = "*\n";

/** What in the worktree is not what the runner prepared: a control folder or the `.git` pointer that is a link, the wrong kind
 *  of entry, or (where the runner is root) owned by someone else. A missing control folder is not a problem here: it is made. */
export async function brokenControlPaths(worktree: string): Promise<string[]> {
  const names = [...CONTROL_FOLDERS, POINTER_FILE];
  const found = await Promise.all(names.map(async (name) => ({ name, problem: await problemOf(worktree, name) })));

  return found.filter((entry) => entry.problem).map((entry) => entry.name);
}

/** Removes the control paths `brokenControlPaths` found, so the preparer makes them again. A broken `.git` pointer is left to the
 *  caller: the worktree itself is made again. */
export async function removeBrokenControlFolders(worktree: string, broken: string[]): Promise<void> {
  for (const name of broken.filter((entry) => CONTROL_FOLDERS.includes(entry))) {
    await rm(join(worktree, name), { recursive: true, force: true });
  }
}

/** Makes sure Claude's and Codex's folders exist as real folders hiding their own contents from git: the sandbox mounts them, and
 *  a mount of a missing folder fails the sandbox's start. */
export async function ensureControlFolders(worktree: string): Promise<void> {
  for (const name of CONTROL_FOLDERS) {
    await ensureWorktreeFolder(worktree, name);
    await writeWorktreeText(worktree, join(name, ".gitignore"), IGNORE_ALL);
  }
}

/** Gives the sandbox user the run's worktree; the control paths stay root's. Call it while no process of the run is running. Does nothing
 *  where the runner is not root on a system with chown. The shared clone is never given to it: the sandbox has a git dir of its own (RunRepos). */
export async function prepareSandboxOwnership(worktree: string): Promise<void> {
  if (!canChangeOwners()) {
    return;
  }

  const owner = `${SANDBOX_UID}:${SANDBOX_GID}`;
  const controls = [...CONTROL_FOLDERS, POINTER_FILE];
  const handedOver = (await readdir(worktree)).filter((name) => !controls.includes(name));

  // The folder itself, then everything in it except the control paths: they are never the sandbox user's, not even for a moment, and are not touched here.
  await run("chown", ["-h", owner, worktree]);
  await chown(handedOver.map((name) => join(worktree, name)), owner);
}

/** Gives the sandbox user a run's own git dir, except its `config` and `hooks`, which stay root's (the sandbox mounts them read-only). */
export async function giveRunRepoToSandbox(runRepo: string): Promise<void> {
  if (!canChangeOwners()) {
    return;
  }

  await chown([runRepo], `${SANDBOX_UID}:${SANDBOX_GID}`);
  await chown(READ_ONLY_IN_RUN_REPO.map((name) => join(runRepo, name)), "0:0");
}

async function problemOf(worktree: string, name: string): Promise<string | null> {
  try {
    const info = await lstat(join(worktree, name));
    const isWrongKind = info.isSymbolicLink() || (name === POINTER_FILE ? !info.isFile() : !info.isDirectory());

    return isWrongKind || (canChangeOwners() && info.uid !== 0) ? name : null;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return null;
    }

    throw error;
  }
}

/** At the runner's start: the Claude CLI runs as the sandbox user, so its state folder (CLAUDE_CONFIG_DIR: sign-in, transcripts) is that
 *  user's; Codex runs as the runner, so its home (the sign-in) is closed to everyone else. Does nothing where the runner is not root. */
export async function prepareCliAccount(folders: { claudeConfigDir?: string; codexHome?: string }): Promise<void> {
  if (!canChangeOwners()) {
    return;
  }

  if (folders.claudeConfigDir) {
    await chown([folders.claudeConfigDir], `${SANDBOX_UID}:${SANDBOX_GID}`);
  }

  if (folders.codexHome) {
    await run("chmod", ["700", ...(await existing([folders.codexHome]))]);
  }
}

/** The runner is root on a system that has chown: files can be given to the sandbox user. */
export function canChangeOwners(): boolean {
  return process.platform !== "win32" && process.getuid?.() === 0;
}

// -h: a link inside the tree changes the link, never what it points at. -R does not follow links.
async function chown(paths: string[], owner: string): Promise<void> {
  await run("chown", ["-R", "-h", owner, ...(await existing(paths))]);
}

async function existing(paths: string[]): Promise<string[]> {
  const checks = await Promise.all(paths.map((path) => lstat(path).then(() => true, () => false)));

  return paths.filter((_, index) => checks[index]);
}
