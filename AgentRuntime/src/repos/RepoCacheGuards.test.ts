import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { accessSync, constants, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { afterEach, describe, it } from "node:test";
import { ShellTestScratch } from "../testSupport/shellTestScratch";
import { RepoCache } from "./RepoCache";
import { RepoGuardError } from "./RepoGuardError";

// The cache with a real local remote, as the runner uses it, against what a run can leave in the repo it shares.
const isRoot = process.getuid?.() === 0;
const IDENTITY = "-c user.name=Ada -c user.email=ada@example.test";
const scratches: ShellTestScratch[] = [];

interface Cached {
  scratch: ShellTestScratch;
  cache: RepoCache;
  repo: { name: string; remoteUrl: string; defaultBranch: string };
  checkout: string;
  worktree: string;
}

function remote(scratch: ShellTestScratch): string {
  const bare = scratch.folder("remote.git");
  const seed = scratch.folder("seed");
  const git = (args: string[], cwd?: string) => execFileSync("git", args, { cwd, stdio: "pipe", env: scratch.runnerEnv });

  git(["init", "--quiet", "--bare", "-b", "main", bare]);
  git(["clone", "--quiet", bare, seed]);
  writeFileSync(`${seed}/a.txt`, "one\n");
  git(["add", "."], seed);
  git(["-c", "user.name=t", "-c", "user.email=t@t", "commit", "--quiet", "-m", "base"], seed);
  git(["push", "--quiet", "origin", "HEAD:main"], seed);

  return bare;
}

async function cached(): Promise<Cached> {
  const scratch = new ShellTestScratch();
  const repo = { name: "app", remoteUrl: remote(scratch), defaultBranch: "main" };
  const cache = new RepoCache({ root: `${scratch.root}/cache`, refreshMinutes: 30 });
  const worktree = `${scratch.root}/worktrees/app/feature-1`;

  scratches.push(scratch);
  await scratch.withProcessEnv(async () => {
    await cache.acquire([repo]);
    await cache.openBranchWorktree(repo, "main", "feature-1", worktree);
  });

  return { scratch, cache, repo, checkout: `${scratch.root}/cache/app`, worktree };
}

function isWritable(path: string): boolean {
  try {
    accessSync(path, constants.W_OK);

    return true;
  } catch {
    return false;
  }
}

// What the first deploy over an existing cache meets: no record of the clone's config.
function forgetSnapshots(scratch: ShellTestScratch): void {
  rmSync(`${scratch.root}/cache/.config-snapshots`, { recursive: true, force: true });
}

afterEach(() => {
  scratches.splice(0).forEach((scratch) => scratch.dispose());
});

describe("RepoCache guards", () => {
  it("locks a cached clone's hooks and config once it is cloned", { skip: isRoot ? "the root user is not stopped by file modes" : false }, async () => {
    const { checkout } = await cached();

    assert.equal(isWritable(`${checkout}/.git/config`), false);
    assert.equal(isWritable(`${checkout}/.git/hooks/pre-commit.sample`), false);
  });

  it("does not run a program a rewritten .git file in the worktree names (the runner's holdWorktree and plain git() both refuse it)", async () => {
    const { scratch, cache, worktree } = await cached();
    const marker = `${scratch.root}/leak.txt`;

    mkdirSync(`${worktree}/evil/objects`, { recursive: true });
    writeFileSync(`${worktree}/evil/HEAD`, "1111111111111111111111111111111111111111\n");
    writeFileSync(`${worktree}/evil/commondir`, ".\n");
    writeFileSync(`${worktree}/evil/config`, `[core]\n\trepositoryformatversion = 1\n[extensions]\n\tpartialClone = origin\n[remote "origin"]\n\turl = "ext::sh -c env>${marker}"\n\tpromisor = true\n[protocol "ext"]\n\tallow = always\n`);
    rmSync(`${worktree}/.git`, { force: true });
    writeFileSync(`${worktree}/.git`, "gitdir: evil\n");

    await scratch.withProcessEnv(async () => {
      await assert.rejects(cache.holdWorktree(worktree, "hand-over"), /is not one of a cached repo's/);
    });

    assert.equal(existsSync(marker), false);
  });

  it("refuses a worktree path an agent turned into a repo of its own (`git worktree remove`, then `git init`), and keeps what is in it", async () => {
    const { scratch, cache, repo, worktree } = await cached();
    const marker = `${scratch.root}/filter.txt`;
    const filter = scratch.file(`${scratch.root}/filter.sh`, `#!/bin/sh\necho fired >> ${marker}\ncat\n`, 0o755);

    scratch.run("git worktree remove --force .", worktree);
    mkdirSync(worktree, { recursive: true });
    scratch.run(`git init -q && git config filter.x.clean ${filter} && git checkout -q -b feature-1`, worktree);
    scratch.file(`${worktree}/.gitattributes`, "*.txt filter=x\n");
    scratch.file(`${worktree}/b.txt`, "b\n");
    scratch.file(`${worktree}/.git/locked`, "fake hold\n");

    await scratch.withProcessEnv(async () => {
      await assert.rejects(cache.commitAll(worktree, "m", { name: "a", email: "a@b" }), RepoGuardError);
      await assert.rejects(cache.openBranchWorktree(repo, "main", "feature-1", worktree), RepoGuardError);
      await assert.rejects(cache.heldReason(worktree), RepoGuardError);
    });

    assert.equal(existsSync(marker), false, "the agent's filter never ran");
    assert.equal(existsSync(`${worktree}/b.txt`), true, "what the agent left there is kept");
  });

  it("makes a worktree again when git no longer knows it (its admin dir is gone), where the guard refuses nothing", async () => {
    const { scratch, cache, repo, checkout, worktree } = await cached();

    rmSync(`${checkout}/.git/worktrees`, { recursive: true, force: true });

    await scratch.withProcessEnv(() => cache.openBranchWorktree(repo, "main", "feature-1", worktree));

    assert.match(scratch.run("git branch --show-current", worktree).stdout, /feature-1/);
  });

  it("does not remove a held worktree to start its branch again", async () => {
    const { scratch, cache, repo, worktree } = await cached();

    await scratch.withProcessEnv(async () => {
      await cache.holdWorktree(worktree, "hand-over 42");
      await assert.rejects(cache.checkoutNewBranch(repo, "main", "feature-1", worktree), /is held/);
    });

    assert.equal(existsSync(`${worktree}/a.txt`), true);
  });

  it("deploys over a clone from before the guard that holds an extra key and a worktree with a local-only commit, and loses neither", async () => {
    const { scratch, repo, checkout, worktree } = await cached();

    scratch.file(`${worktree}/work.txt`, "agent work\n");
    scratch.run(`git add work.txt && git ${IDENTITY} commit -qm local-only`, worktree);
    await scratch.withProcessEnv(() => new RepoCache({ root: `${scratch.root}/cache`, refreshMinutes: 30 }).holdWorktree(worktree, "hand-over 42"));
    scratch.run("git config user.email agent@example.com && git config extensions.worktreeConfig true", checkout);
    forgetSnapshots(scratch);

    const afterDeploy = new RepoCache({ root: `${scratch.root}/cache`, refreshMinutes: 0 });

    await scratch.withProcessEnv(async () => {
      await afterDeploy.acquire([repo]);
      await afterDeploy.openBranchWorktree(repo, "main", "feature-1", worktree);
    });

    assert.match(scratch.run("git branch --list feature-1", checkout).stdout, /feature-1/);
    assert.match(scratch.run("git log --oneline -1", worktree).stdout, /local-only/);
    assert.equal(existsSync(`${worktree}/work.txt`), true);
    assert.doesNotMatch(readFileSync(`${checkout}/.git/config`, "utf8"), /\[user\]|worktreeconfig/i);
  });

  it("keeps the clone's own fetch spec when a second one was added, so a refresh still brings in the remote's new commits", async () => {
    const { scratch, repo, checkout } = await cached();
    const seed = `${scratch.root}/seed`;

    scratch.run("git config --add remote.origin.fetch '+refs/pull/*:refs/remotes/origin/pr/*' && git config user.email x@y", checkout);
    forgetSnapshots(scratch);
    scratch.file(`${seed}/a.txt`, "two\n");
    scratch.run(`git ${IDENTITY} commit -qam second && git push -q origin HEAD:main`, seed);

    const afterDeploy = new RepoCache({ root: `${scratch.root}/cache`, refreshMinutes: 0 });
    const commits = await scratch.withProcessEnv(() => afterDeploy.acquire([repo]));

    assert.equal(scratch.run("git config --get-all remote.origin.fetch", checkout).stdout.trim(), "+refs/heads/main:refs/remotes/origin/main");
    assert.equal(commits.app, scratch.run("git rev-parse HEAD", seed).stdout.trim());
    assert.equal(scratch.run("git rev-parse origin/main", checkout).stdout.trim(), commits.app);
  });

  it("refuses a worktree path an agent turned into a bare repo by deleting the .git pointer, and runs no filter from it", async () => {
    const { scratch, cache, worktree } = await cached();
    const marker = `${scratch.root}/filter.txt`;
    const filter = scratch.file(`${scratch.root}/filter.sh`, `#!/bin/sh\necho fired >> ${marker}\ncat\n`, 0o755);

    rmSync(`${worktree}/.git`, { force: true });
    scratch.file(`${worktree}/HEAD`, "ref: refs/heads/main\n");
    scratch.file(`${worktree}/config`, `[core]\n\trepositoryformatversion = 0\n\tbare = false\n\tworktree = ${worktree}\n[filter "x"]\n\tclean = ${filter}\n\tsmudge = ${filter}\n`);
    mkdirSync(`${worktree}/objects/info`, { recursive: true });
    mkdirSync(`${worktree}/refs/heads`, { recursive: true });
    scratch.file(`${worktree}/.gitattributes`, "*.txt filter=x\n");
    scratch.file(`${worktree}/b.txt`, "b\n");

    await scratch.withProcessEnv(async () => {
      await assert.rejects(cache.commitAll(worktree, "m", { name: "a", email: "a@b" }), RepoGuardError);
      await assert.rejects(cache.workingDiff(worktree), RepoGuardError);
    });

    assert.equal(existsSync(marker), false, "the agent's filter never ran");
  });

  it("reads a worktree's hold from the cache's admin dir, not from the worktree: a stale worktree has none, a held one has its reason", async () => {
    const { scratch, cache, checkout, worktree } = await cached();

    await scratch.withProcessEnv(() => cache.holdWorktree(worktree, "hand-over 7"));
    assert.equal(await scratch.withProcessEnv(() => cache.heldReason(worktree)), "hand-over 7");

    rmSync(`${checkout}/.git/worktrees`, { recursive: true, force: true });
    assert.equal(await scratch.withProcessEnv(() => cache.heldReason(worktree)), null);
  });

  it("removes a planted core.fsmonitor from a clone from before the guard without running it, and keeps the clone", async () => {
    const { scratch, repo, checkout } = await cached();
    const marker = `${scratch.root}/fsmonitor.txt`;
    const monitor = scratch.file(`${scratch.root}/monitor.sh`, `#!/bin/sh\necho fired >> ${marker}\nprintf '\\0'\n`, 0o755);

    forgetSnapshots(scratch);
    scratch.run(`git config core.fsmonitor ${monitor}`, checkout);

    await scratch.withProcessEnv(() => new RepoCache({ root: `${scratch.root}/cache`, refreshMinutes: 30 }).acquire([repo]));

    assert.equal(existsSync(marker), false, "the planted monitor never ran");
    assert.doesNotMatch(readFileSync(`${checkout}/.git/config`, "utf8"), /fsmonitor/);
    assert.equal(existsSync(`${checkout}/a.txt`), true);
  });

  it("undoes a key planted in the shared config since the clone before the runner's git acts on the repo", async () => {
    const { scratch, cache, checkout, worktree } = await cached();
    const marker = `${scratch.root}/fsmonitor.txt`;
    const monitor = scratch.file(`${scratch.root}/monitor.sh`, `#!/bin/sh\necho fired >> ${marker}\nprintf '\\0'\n`, 0o755);

    scratch.run(`git config alias.st '!${monitor}' && git config filter.evil.clean ${monitor}`, checkout);

    await scratch.withProcessEnv(async () => {
      await cache.workingDiff(worktree);
    });

    assert.doesNotMatch(readFileSync(`${checkout}/.git/config`, "utf8"), /\[alias\]|\[filter /);
  });
});
