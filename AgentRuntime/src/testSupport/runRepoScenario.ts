import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { RepoCache } from "../repos/RepoCache";
import { SANDBOX_GID, SANDBOX_UID, ensureControlFolders, prepareSandboxOwnership } from "../repos/sandboxOwnership";

export const RUN_ID = "run-7";
export const BRANCH = "feature/1-totals";

export interface RunRepoScenario {
  root: string;
  cache: RepoCache;
  repo: { name: string; remoteUrl: string; defaultBranch: string };
  remote: string;
  checkout: string;
  worktree: string;
  runRepo: string;
  objectsDir: string;
  base: string;
  /** git in the shared clone, as the runner. */
  git(args: string[], cwd?: string): string;
  /** A command in the worktree as the sandbox user (uid 1000) with the run repo as the worktree's git dir, as the sandbox does it. */
  sandbox(command: string): { status: number | null; output: string };
}

// A remote with a commit on main, a cache that cloned it, a branch's worktree opened and prepared as the runner does, and the run's own git dir.
// Linux and root only (the sandbox user is a real user). `partial`: the remote allows filters and is reached by a file:// URL, so the shared clone is a real
// partial clone (blobs left out, a promisor remote), as clones of big repos are.
export async function runRepoScenario(options: { partial?: boolean } = {}): Promise<RunRepoScenario> {
  const root = mkdtempSync(join(tmpdir(), "run-repo-"));
  const remote = join(root, "remote.git");
  const seed = join(root, "seed");
  const plain = (args: string[], cwd?: string) => execFileSync("git", args, { cwd, stdio: "pipe" }).toString();

  chmodSync(root, 0o755);
  plain(["init", "--quiet", "--bare", "-b", "main", remote]);
  plain(["clone", "--quiet", remote, seed]);

  if (options.partial) {
    plain(["config", "uploadpack.allowFilter", "true"], remote);
    plain(["config", "uploadpack.allowAnySHA1InWant", "true"], remote);
    writeFileSync(join(seed, "old.txt"), "old v1\n".repeat(50));
    plain(["add", "."], seed);
    plain(["-c", "user.name=t", "-c", "user.email=t@t", "commit", "--quiet", "-m", "older"], seed);
    writeFileSync(join(seed, "old.txt"), "old v2\n".repeat(50));
  }

  writeFileSync(join(seed, "a.txt"), "one\n");
  plain(["add", "."], seed);
  plain(["-c", "user.name=t", "-c", "user.email=t@t", "commit", "--quiet", "-m", "base"], seed);
  plain(["push", "--quiet", "origin", "HEAD:main"], seed);

  const cache = new RepoCache({ root: join(root, "cache"), refreshMinutes: 30 });
  const repo = { name: "app", remoteUrl: options.partial ? `file://${remote}` : remote, defaultBranch: "main" };
  const worktree = join(root, ".worktrees", "cache", "app", "feature-1-totals");

  mkdirSync(join(root, ".worktrees", "cache", "app"), { recursive: true });
  await cache.acquire([repo]);
  await cache.openBranchWorktree(repo, "main", BRANCH, worktree);
  await ensureControlFolders(worktree);
  await prepareSandboxOwnership(worktree);

  const dirs = await cache.worktreeGitDirs(worktree);

  if (!dirs) {
    throw new Error("the cache does not know its own worktree");
  }

  const opened = await cache.openRunRepo(repo, RUN_ID, BRANCH, worktree, dirs.adminDir);

  for (const folder of [join(root, "cache"), join(root, ".worktrees"), join(root, ".worktrees", "cache"), join(root, ".worktrees", "cache", "app"), join(root, ".runs"), join(root, ".runs", "cache"), join(root, ".runs", "cache", "app")]) {
    chmodSync(folder, 0o755);
  }

  const sandbox = (command: string) => {
    const env = { PATH: process.env.PATH, HOME: tmpdir(), GIT_AUTHOR_NAME: "Sandbox", GIT_AUTHOR_EMAIL: "s@s", GIT_COMMITTER_NAME: "Sandbox", GIT_COMMITTER_EMAIL: "s@s", GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "safe.directory", GIT_CONFIG_VALUE_0: "*", GIT_CONFIG_NOSYSTEM: "1" };
    const result = spawnSync("bash", ["-c", command], { cwd: worktree, env, encoding: "utf8", uid: SANDBOX_UID, gid: SANDBOX_GID });

    return { status: result.status, output: `${result.stdout}${result.stderr}` };
  };

  return { root, cache, repo, remote, checkout: join(root, "cache", "app"), worktree, runRepo: opened.runRepo, objectsDir: opened.objectsDir, base: opened.base, git: (args, cwd = join(root, "cache", "app")) => plain(args, cwd), sandbox };
}
