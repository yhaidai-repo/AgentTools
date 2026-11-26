import { RepoCache, type RepoRef } from "@agenttools/runtime";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { WorktreeLeases } from "../WorktreeLeases";
import type { PcCheckoutsHost } from "./models/PcCheckoutsHost";

const AUTHOR = ["-c", "user.name=t", "-c", "user.email=t@t"];
const PERSON = { name: "t", email: "t@t" };

/** Test repos for Read PC checkouts: a remote, PowerLoom's cache with a clone of it (the vault "work"), and a "repos folder" of the PC holding a person's clone. The
 *  repos folder is mounted where the PC has it (the same path), so the paths git writes there are the ones the reader follows. */
export interface PcFixture {
  root: string;
  cache: RepoCache;
  repo: RepoRef;
  host: PcCheckoutsHost;
  leases: WorktreeLeases;
  /** The person's clone, under the repos folder. */
  person: string;
  deps: { repoCache: RepoCache; repoCacheRoot: string; worktreeLeases: WorktreeLeases; pcCheckouts: PcCheckoutsHost };
  git(args: string[], cwd?: string, input?: string): string;
  write(folder: string, files: Record<string, string>): void;
  commit(folder: string, files: Record<string, string>): string;
  /** PowerLoom's own worktree of a branch, with a commit of these files on it. */
  runnerBranch(branch: string, files: Record<string, string>): Promise<{ path: string; head: string }>;
}

export async function pcFixture(): Promise<PcFixture> {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "pc-checkouts-")));
  const remote = join(root, "remote.git");
  const repos = join(root, "repos");
  const person = join(repos, "app");
  const git = (args: string[], cwd?: string, input?: string) => execFileSync("git", ["-c", "core.autocrlf=false", ...args], { cwd, input, stdio: "pipe" }).toString().trim();
  const write = (folder: string, files: Record<string, string>) => writeFiles(folder, files);
  const commit = (folder: string, files: Record<string, string>) => commitFiles(git, folder, files);

  git(["init", "--quiet", "--bare", "-b", "main", remote]);
  git(["clone", "--quiet", "--no-local", remote, person]);
  commit(person, { "a.txt": "base\n", ".gitignore": "build/\n" });
  git(["push", "--quiet", "origin", "HEAD:main"], person);

  const cacheRoot = join(root, "cache");
  const cache = new RepoCache({ root: join(cacheRoot, "work"), refreshMinutes: 30 });
  const repo = { name: "app", remoteUrl: remote, defaultBranch: "main" };
  const host = { folder: { hostRoot: repos, mount: repos }, userGitConfig: null };
  const leases = new WorktreeLeases();

  await cache.acquire([repo]);

  const runnerBranch = async (branch: string, files: Record<string, string>) => {
    const path = join(cacheRoot, ".worktrees", "work", "app", branch.replace(/[^\w.-]+/g, "-"));

    await cache.openBranchWorktree(repo, "main", branch, path);
    write(path, files);

    return { path, head: (await cache.commitAll(path, "runner work", PERSON))! };
  };

  return { root, cache, repo, host, leases, person, deps: { repoCache: cache, repoCacheRoot: cacheRoot, worktreeLeases: leases, pcCheckouts: host }, git, write, commit, runnerBranch };
}

function writeFiles(folder: string, files: Record<string, string>): void {
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(join(folder, name, ".."), { recursive: true });
    writeFileSync(join(folder, name), text);
  }
}

function commitFiles(git: (args: string[], cwd?: string) => string, folder: string, files: Record<string, string>): string {
  writeFiles(folder, files);
  git(["add", "."], folder);
  git([...AUTHOR, "commit", "--quiet", "-m", "work"], folder);

  return git(["rev-parse", "HEAD"], folder);
}
