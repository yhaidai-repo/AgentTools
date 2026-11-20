import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { RepoCache } from "./RepoCache";

const author = { name: "PowerLoom agent", email: "agent@powerloom.local" };

// A bare "remote" with one commit on main, and a cache that cloned it.
function remoteWithMain(): { remote: string; root: string } {
  const root = mkdtempSync(join(tmpdir(), "repo-writes-"));
  const remote = join(root, "remote.git");
  const seed = join(root, "seed");
  const git = (args: string[], cwd?: string) => execFileSync("git", args, { cwd, stdio: "pipe" });

  git(["init", "--quiet", "--bare", "-b", "main", remote]);
  git(["clone", "--quiet", remote, seed]);
  writeFileSync(join(seed, "a.txt"), "one\n");
  git(["add", "."], seed);
  git(["-c", "user.name=t", "-c", "user.email=t@t", "commit", "--quiet", "-m", "base"], seed);
  git(["push", "--quiet", "origin", "HEAD:main"], seed);

  return { remote, root };
}

// A branch of the remote with one commit on top of main, pushed from the seed clone; returns that commit.
function pushBranch(root: string, branch: string, file: string): string {
  const seed = join(root, "seed");
  const git = (args: string[]) => execFileSync("git", args, { cwd: seed, stdio: "pipe" }).toString().trim();

  git(["checkout", "--quiet", "-b", branch]);
  writeFileSync(join(seed, file), "pull request\n");
  git(["add", "."]);
  git(["-c", "user.name=t", "-c", "user.email=t@t", "commit", "--quiet", "-m", branch]);
  git(["push", "--quiet", "origin", `HEAD:${branch}`]);

  return git(["rev-parse", "HEAD"]);
}

describe("RepoCache writes", () => {
  it("starts a branch from the remote's base, commits in its own worktree and pushes only that branch", async () => {
    const { remote, root } = remoteWithMain();
    const cache = new RepoCache({ root: join(root, "cache"), refreshMinutes: 30 });
    const repo = { name: "app", remoteUrl: remote, defaultBranch: "main" };
    const work = join(root, "work", "app");

    await cache.acquire([repo]);
    const base = await cache.checkoutNewBranch(repo, "main", "powerloom/at-1-001-r7", work);
    writeFileSync(join(work, "a.txt"), "two\n");
    writeFileSync(join(work, "b.txt"), "new\n");
    const diff = await cache.workingDiff(work);
    const commit = await cache.commitAll(work, "Change a, add b", author);
    const nothing = await cache.commitAll(work, "again", author);
    await cache.pushBranch(work, "powerloom/at-1-001-r7");

    const pushed = execFileSync("git", ["--git-dir", remote, "log", "--format=%H %an %s", "-1", "powerloom/at-1-001-r7"]).toString().trim();
    const main = execFileSync("git", ["--git-dir", remote, "rev-parse", "main"]).toString().trim();

    assert.match(diff, /\+two/);
    assert.match(diff, /b\.txt/);
    assert.equal(pushed, `${commit} PowerLoom agent Change a, add b`);
    assert.equal(nothing, null);
    assert.equal(main, base);
    assert.equal(readFileSync(join(root, "cache", "app", "a.txt"), "utf8"), "one\n");
  });

  it("opens a branch's worktree once and reuses it, with its commits, in later runs", async () => {
    const { remote, root } = remoteWithMain();
    const cache = new RepoCache({ root: join(root, "cache"), refreshMinutes: 30 });
    const repo = { name: "app", remoteUrl: remote, defaultBranch: "main" };
    const work = join(root, "work", "app");

    await cache.acquire([repo]);
    await cache.openBranchWorktree(repo, "main", "feature/1-totals", work);
    writeFileSync(join(work, "b.txt"), "planned\n");
    const commit = await cache.commitAll(work, "Plan", author);
    writeFileSync(join(work, "c.txt"), "uncommitted\n");
    await cache.openBranchWorktree(repo, "main", "feature/1-totals", work);
    const uncommittedKept = existsSync(join(work, "c.txt"));
    rmSync(work, { recursive: true, force: true });
    await cache.openBranchWorktree(repo, "main", "feature/1-totals", work);

    const head = execFileSync("git", ["rev-parse", "HEAD"], { cwd: work }).toString().trim();

    assert.equal(uncommittedKept, true);
    assert.equal(head, commit);
    assert.match(readFileSync(join(work, "b.txt"), "utf8"), /^planned\r?\n$/);
  });

  it("brings a branch that lives on the remote up to its tip by a fast-forward, keeps its own commits and refuses a branch that diverged", async () => {
    const { remote, root } = remoteWithMain();
    const cache = new RepoCache({ root: join(root, "cache"), refreshMinutes: 30 });
    const repo = { name: "app", remoteUrl: remote, defaultBranch: "main" };
    const seed = join(root, "seed");
    const work = join(root, "work", "app");
    const git = (args: string[], cwd: string) => execFileSync("git", args, { cwd, stdio: "pipe" }).toString().trim();
    const pushFromSeed = (file: string) => {
      writeFileSync(join(seed, file), "x\n");
      git(["add", "."], seed);
      git(["-c", "user.name=t", "-c", "user.email=t@t", "commit", "--quiet", "-m", file], seed);
      git(["push", "--quiet", "origin", "HEAD:feature/pr"], seed);
    };

    git(["checkout", "--quiet", "-b", "feature/pr"], seed);
    pushFromSeed("first.txt");
    await cache.acquire([repo]);
    await cache.openBranchWorktree(repo, "feature/pr", "feature/pr", work);
    pushFromSeed("second.txt");
    await cache.followRemoteBranch(repo, "feature/pr", work);

    const caughtUp = existsSync(join(work, "second.txt"));
    const ownCommit = (writeFileSync(join(work, "own.txt"), "fix\n"), await cache.commitAll(work, "Fix", author));
    await cache.followRemoteBranch(repo, "feature/pr", work);
    const keptOwn = git(["rev-parse", "HEAD"], work) === ownCommit;

    pushFromSeed("third.txt");

    const refused = await cache.followRemoteBranch(repo, "feature/pr", work).then(() => null, (error: Error) => error.message);

    assert.equal(caughtUp, true);
    assert.equal(keptOwn, true);
    assert.match(refused ?? "", /^Branch feature\/pr has commits that origin\/feature\/pr doesn't have, and origin\/feature\/pr has commits it doesn't .* Nothing was changed\.$/);
    assert.equal(git(["rev-parse", "HEAD"], work), ownCommit);
    assert.equal(existsSync(join(work, "third.txt")), false);
  });

  it("starts a work branch the remote already has (a pull request's) from that branch, not from the base", async () => {
    const { remote, root } = remoteWithMain();
    const cache = new RepoCache({ root: join(root, "cache"), refreshMinutes: 30 });
    const repo = { name: "app", remoteUrl: remote, defaultBranch: "main" };
    const work = join(root, "work", "app");
    const prCommit = pushBranch(root, "improvement/9-totals", "totals.txt");

    await cache.acquire([repo]);
    await cache.openBranchWorktree(repo, "main", "improvement/9-totals", work);

    const head = execFileSync("git", ["rev-parse", "HEAD"], { cwd: work }).toString().trim();

    assert.equal(head, prCommit);
    assert.equal(existsSync(join(work, "totals.txt")), true);
    assert.equal(await cache.hasRemoteBranch(repo, "improvement/9-totals"), true);
    assert.equal(await cache.hasRemoteBranch(repo, "powerloom/pbi-9"), false);
  });

  it("throws when the remote can't be asked, instead of reporting the branch as missing", async () => {
    const { remote, root } = remoteWithMain();
    const cache = new RepoCache({ root: join(root, "cache"), refreshMinutes: 30 });
    const repo = { name: "app", remoteUrl: remote, defaultBranch: "main" };

    await cache.acquire([repo]);
    rmSync(remote, { recursive: true, force: true });

    const failure = await cache.hasRemoteBranch(repo, "improvement/9-totals").then(() => null, (error: Error) => error.message);

    assert.match(failure ?? "", /^Could not ask the remote whether it has branch improvement\/9-totals: git ls-remote/);
  });

  it("holds a worktree for a person: git keeps it, and a switched branch isn't replaced until it is released", async () => {
    const { remote, root } = remoteWithMain();
    const cache = new RepoCache({ root: join(root, "cache"), refreshMinutes: 30 });
    const repo = { name: "app", remoteUrl: remote, defaultBranch: "main" };
    const work = join(root, "work", "app");
    const git = (args: string[], cwd: string) => execFileSync("git", args, { cwd, stdio: "pipe" }).toString();

    await cache.acquire([repo]);
    await cache.openBranchWorktree(repo, "main", "powerloom/pbi-7", work);
    await cache.holdWorktree(work, "held by HT-7-002 until it closes");
    await cache.holdWorktree(work, "held by HT-7-003 until it closes");
    const reason = await cache.heldReason(work);
    git(["checkout", "--quiet", "-b", "review/local"], work);
    const refused = await cache.openBranchWorktree(repo, "main", "powerloom/pbi-7", work).then(() => null, (error: Error) => error.message);
    const listed = git(["worktree", "list", "--porcelain"], join(root, "cache", "app"));
    git(["checkout", "--quiet", "powerloom/pbi-7"], work);
    await cache.releaseWorktree(work);

    assert.equal(reason, "held by HT-7-003 until it closes");
    assert.match(refused ?? "", /is held \(held by HT-7-003 until it closes\)/);
    assert.match(listed, /locked/);
    assert.equal(await cache.heldReason(work), null);
    assert.equal(await cache.heldReason(join(root, "nowhere")), null);
  });
});
