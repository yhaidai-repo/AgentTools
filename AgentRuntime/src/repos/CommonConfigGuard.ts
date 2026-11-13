import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { lstat, mkdir, readFile, readdir, rename, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { promisify } from "node:util";
import type { GitConfigValues } from "../models/GitConfigValues";
import type { RepoGitDirs } from "../models/RepoGitDirs";
import { foreignConfigValues } from "./clonesOwnConfig";
import { readAdminText } from "./gitAdminFile";
import { setWritable } from "./fileModes";
import { RepoGuardError } from "./RepoGuardError";
import { StaleWorktreeError } from "./StaleWorktreeError";
import { withFileLock } from "./withFileLock";

const run = promisify(execFile);
const POINTER_PREFIX = "gitdir:";

// What the runner's own git writes to the shared config (upstream tracking of the worktree branches it opens). Every other
// key is the clone's: an agent's git can write any of them, and a key naming a program (an alias, a filter, a merge or diff
// driver, a remote's upload-pack, a url rewrite, core.fsmonitor) would run with the runner's whole environment.
const THE_RUNNERS_OWN = /^branch\./;

/** Keeps a cached repo's shared config as the clone left it, and keeps the runner's git on the cache's own git dirs.
 *
 *  Config is where a run's git can plant something the runner's own git later acts on, and the runner cannot check each key
 *  it reads: the good config is taken at the clone, and the differences are undone before the runner touches the repo.
 *  The runner's `git()` also overrides the program keys it knows (RUNNER_GIT_CONFIG); this covers the keys it does not.
 *  A config met for the first time (a clone from before this guard) is cleaned, not thrown away: the keys the runner's own
 *  clone does not write are removed (and logged), the rest is taken as the good one. The clone, its branches and the
 *  worktrees' local commits are never deleted for it. Two processes on one volume (the runner and the mcp server) take
 *  that step one at a time.
 *
 *  A worktree's `.git` file is the agent's to rewrite, so it is never followed: the git dirs come from the cache
 *  (`<root>/<repo>/.git/worktrees/<name>`, whose `gitdir` file must lead back to the worktree), and any `.git` file that
 *  leads elsewhere is refused. Checking is by the config file's size and time, so a repo nobody wrote to costs a stat. */
export class CommonConfigGuard {
  private readonly verified = new Map<string, string>();
  private readonly turns = new Map<string, Promise<void>>();

  constructor(private readonly root: string, private readonly snapshots: string, private readonly onRestored: (gitDir: string, keys: string[]) => void = warnRestored) {}

  /** The git dirs of a cached checkout or one of its worktrees; null for a folder of another cache or none. Throws for a
   *  worktree whose `.git` file names one of this cache's dirs that does not lead back to it. */
  async locate(folder: string): Promise<RepoGitDirs | null> {
    const dotGit = join(folder, ".git");
    const info = await lstatOrNull(dotGit);

    if (!info) {
      return null;
    }

    if (info.isDirectory()) {
      return this.isCheckout(folder) ? { commonDir: dotGit, env: {} } : null;
    }

    return this.locateWorktree(folder, dotGit);
  }

  /** Takes the config of a repo cloned just now as the good one. */
  async record(checkout: string): Promise<void> {
    const commonDir = join(checkout, ".git");

    await this.save(commonDir, await readConfig(commonDir));
    this.verified.delete(commonDir);
  }

  /** Makes a cached clone's shared config the runner's own: when none is on record, removes what the runner's clone does not
   *  write (the remote's url is set back to `remoteUrl`) and records the rest as the good one. */
  async adopt(checkout: string, remoteUrl: string): Promise<void> {
    await this.adoptDir(join(checkout, ".git"), remoteUrl);
  }

  /** Undoes what differs from the good config in the repo's shared config; one at a time per repo. */
  verify(commonDir: string): Promise<void> {
    const turn = (this.turns.get(commonDir) ?? Promise.resolve()).then(() => this.verifyDir(commonDir));

    this.turns.set(commonDir, turn.catch(() => undefined));

    return turn;
  }

  private isCheckout(folder: string): boolean {
    return samePath(dirname(resolve(folder)), this.root);
  }

  private async locateWorktree(folder: string, dotGit: string): Promise<RepoGitDirs | null> {
    const text = (await readAdminText(dotGit)) ?? "";
    const target = text.startsWith(POINTER_PREFIX) ? text.slice(POINTER_PREFIX.length).trim() : "";

    if (this.isRunRepo(folder, resolve(folder, target))) {
      return this.locateRunWorktree(folder, dotGit);
    }

    const adminDir = resolve(folder, target);
    const commonDir = dirname(dirname(adminDir));

    if (!target || basename(dirname(adminDir)) !== "worktrees" || basename(commonDir) !== ".git" || !samePath(dirname(dirname(commonDir)), this.root)) {
      return null;
    }

    if (!(await lstatOrNull(adminDir))) {
      throw new StaleWorktreeError(`The worktree ${folder} is stale: git no longer knows it (${adminDir} is gone).`);
    }

    const backLink = ((await readAdminText(join(adminDir, "gitdir"))) ?? "").trim();

    if (!backLink || !samePath(resolve(adminDir, backLink), resolve(dotGit))) {
      throw new RepoGuardError(`The worktree ${folder} is not one of the cache's: its .git file names ${adminDir}, which does not lead back to it.`);
    }

    return { commonDir, env: { GIT_DIR: adminDir, GIT_COMMON_DIR: commonDir, GIT_WORK_TREE: resolve(folder) } };
  }

  // A worktree whose sandbox has its own git dir: its `.git` file names `<runs folder>/<repo>/<runId>`, which the sandbox writes and nothing here
  // reads or runs git in. The shared admin dir is found from the cache: the one whose `gitdir` file (the runner's) leads back to this worktree.
  private isRunRepo(folder: string, target: string): boolean {
    const runs = join(dirname(this.root), ".runs", basename(this.root));

    return samePath(dirname(dirname(target)), runs) && basename(dirname(target)) === basename(dirname(resolve(folder)));
  }

  private async locateRunWorktree(folder: string, dotGit: string): Promise<RepoGitDirs> {
    const commonDir = join(this.root, basename(dirname(resolve(folder))), ".git");
    const adminDir = await this.adminDirLeadingBack(commonDir, dotGit);

    if (adminDir === null) {
      throw new StaleWorktreeError(`The worktree ${folder} is stale: git no longer knows it (no admin dir of ${commonDir} leads back to it).`);
    }

    return { commonDir, env: { GIT_DIR: adminDir, GIT_COMMON_DIR: commonDir, GIT_WORK_TREE: resolve(folder) } };
  }

  private async adminDirLeadingBack(commonDir: string, dotGit: string): Promise<string | null> {
    const names = await readdir(join(commonDir, "worktrees")).catch(() => [] as string[]);
    const admins = names.map((name) => join(commonDir, "worktrees", name));
    const links = await Promise.all(admins.map(async (admin) => ((await readAdminText(join(admin, "gitdir"))) ?? "").trim()));
    const found = admins.findIndex((admin, index) => links[index] !== "" && samePath(resolve(admin, links[index]), resolve(dotGit)));

    return found === -1 ? null : admins[found];
  }

  private async verifyDir(commonDir: string): Promise<void> {
    const file = join(commonDir, "config");
    const signature = await signatureOf(file);

    if (signature === this.verified.get(commonDir)) {
      return;
    }

    const good = (await this.load(commonDir)) ?? (await this.firstSight(commonDir));
    const current = guarded(await readConfig(commonDir));

    await this.restore(commonDir, file, current, good);
    this.verified.set(commonDir, await signatureOf(file));
  }

  // A repo whose config nobody vouched for yet: cleaned, then its config is on record.
  private async firstSight(commonDir: string): Promise<GitConfigValues> {
    await this.adoptDir(commonDir, null);

    return (await this.load(commonDir)) ?? {};
  }

  private adoptDir(commonDir: string, remoteUrl: string | null): Promise<void> {
    return withFileLock(`${this.snapshotFile(commonDir)}.lock`, async () => {
      if (await this.load(commonDir)) {
        return;
      }

      await this.removeForeignKeys(commonDir, remoteUrl);
      await this.save(commonDir, guarded(await readConfig(commonDir)));
    });
  }

  private async removeForeignKeys(commonDir: string, remoteUrl: string | null): Promise<void> {
    const file = join(commonDir, "config");
    const config = guarded(await readConfig(commonDir));
    const foreign = foreignConfigValues(config, remoteUrl);
    const keys = Object.keys(foreign);

    if (keys.length === 0) {
      return;
    }

    await setWritable(file, true);

    for (const key of keys) {
      await setKey(file, key, keptValues(key, config[key], foreign[key], remoteUrl));
    }

    this.onRestored(commonDir, keys);
  }

  private async restore(commonDir: string, file: string, current: GitConfigValues, good: GitConfigValues): Promise<void> {
    const changed = Object.keys({ ...current, ...good }).filter((key) => (current[key] ?? []).join("\n") !== (good[key] ?? []).join("\n"));

    if (changed.length === 0) {
      return;
    }

    await setWritable(file, true);

    for (const key of changed) {
      await setKey(file, key, good[key] ?? []);
    }

    this.onRestored(commonDir, changed);
  }

  private async load(commonDir: string): Promise<GitConfigValues | null> {
    try {
      return JSON.parse(await readFile(this.snapshotFile(commonDir), "utf8")) as GitConfigValues;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return null;
      }

      throw error;
    }
  }

  private async save(commonDir: string, config: GitConfigValues): Promise<void> {
    const file = this.snapshotFile(commonDir);
    const temporary = `${file}.${process.pid}.tmp`;

    await mkdir(this.snapshots, { recursive: true });
    await writeFile(temporary, JSON.stringify(guarded(config)), "utf8");
    await rename(temporary, file);
  }

  private snapshotFile(commonDir: string): string {
    return join(this.snapshots, `${createHash("sha256").update(resolve(commonDir)).digest("hex").slice(0, 16)}.json`);
  }
}

// What stays of a key that held foreign values: its other values (the clone's own fetch spec next to a second one), and for the
// remote's url, the expected one.
function keptValues(key: string, values: string[], foreign: string[], remoteUrl: string | null): string[] {
  const kept = values.filter((value) => !foreign.includes(value));

  return key === "remote.origin.url" && remoteUrl && kept.length === 0 ? [remoteUrl] : kept;
}

function warnRestored(gitDir: string, keys: string[]): void {
  console.warn(`The git config of ${gitDir} held settings the runner's clone does not write; restored or removed: ${keys.join(", ")}.`);
}

function guarded(config: GitConfigValues): GitConfigValues {
  return Object.fromEntries(Object.entries(config).filter(([key]) => !THE_RUNNERS_OWN.test(key)));
}

function samePath(left: string, right: string): boolean {
  const normal = (path: string) => resolve(path).split("\\").join("/").replace(/\/$/, "");

  return process.platform === "win32" ? normal(left).toLowerCase() === normal(right).toLowerCase() : normal(left) === normal(right);
}

async function lstatOrNull(path: string) {
  try {
    return await lstat(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return null;
    }

    throw error;
  }
}

async function signatureOf(file: string): Promise<string> {
  const info = await stat(file);

  return `${info.size}:${info.mtimeMs}`;
}

// `git config --file` reads and writes that one file and runs nothing named in it. Its folder is the temp folder, so no repo is looked up.
async function readConfig(commonDir: string): Promise<GitConfigValues> {
  const { stdout } = await run("git", ["config", "--file", join(commonDir, "config"), "--list", "-z"], { cwd: tmpdir() });
  const config: GitConfigValues = {};

  for (const entry of stdout.split(String.fromCharCode(0)).filter((text) => text !== "")) {
    const separator = entry.indexOf("\n");
    const key = separator === -1 ? entry : entry.slice(0, separator);

    (config[key] ??= []).push(separator === -1 ? "true" : entry.slice(separator + 1));
  }

  return config;
}

async function setKey(file: string, key: string, values: string[]): Promise<void> {
  await run("git", ["config", "--file", file, "--unset-all", key], { cwd: tmpdir() }).catch(ignoreMissingKey);

  for (const value of values) {
    await run("git", ["config", "--file", file, "--add", key, value], { cwd: tmpdir() });
  }
}

// git config exits with 5 when the key is not in the file.
function ignoreMissingKey(error: { code?: number }): void {
  if (error.code !== 5) {
    throw error;
  }
}
