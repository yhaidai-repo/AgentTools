import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, it } from "node:test";
import { RepoCache } from "./RepoCache";

async function heldWork(): Promise<{ cache: RepoCache; repo: { name: string; remoteUrl: string; defaultBranch: string }; work: string }> {
  const root = mkdtempSync(join(tmpdir(), "repo-holds-"));
  const remote = join(root, "remote.git");
  const seed = join(root, "seed");
  const git = (args: string[], cwd?: string) => execFileSync("git", args, { cwd, stdio: "pipe" });

  git(["init", "--quiet", "--bare", "-b", "main", remote]);
  git(["clone", "--quiet", remote, seed]);
  writeFileSync(join(seed, "a.txt"), "one\n");
  git(["add", "."], seed);
  git(["-c", "user.name=t", "-c", "user.email=t@t", "commit", "--quiet", "-m", "base"], seed);
  git(["push", "--quiet", "origin", "HEAD:main"], seed);

  const cache = new RepoCache({ root: join(root, "cache"), refreshMinutes: 30 });
  const repo = { name: "app", remoteUrl: remote, defaultBranch: "main" };
  const work = join(root, "work", "app");

  await cache.acquire([repo]);
  await cache.openBranchWorktree(repo, "main", "powerloom/pbi-7", work);
  await cache.holdWorktree(work, "held by HT-7-002");

  return { cache, repo, work };
}

describe("RepoCache holds", () => {
  it("lists the held worktrees of the cache", async () => {
    const { cache, work } = await heldWork();

    assert.deepEqual(await cache.heldWorktrees(), [{ path: resolve(work), reason: "held by HT-7-002" }]);
  });

  it("releases a clean worktree, and its branch can be checked out again", async () => {
    const { cache, repo, work } = await heldWork();

    const kept = await cache.releaseWhenNothingUnsaved(work);

    assert.equal(kept, null);
    assert.equal(await cache.heldReason(work), null);
    await cache.openBranchWorktree(repo, "main", "powerloom/pbi-7", work);
  });

  it("keeps a worktree with uncommitted changes held", async () => {
    const { cache, work } = await heldWork();

    writeFileSync(join(work, "a.txt"), "changed\n");

    assert.match((await cache.releaseWhenNothingUnsaved(work)) ?? "", /uncommitted/);
    assert.notEqual(await cache.heldReason(work), null);
  });

  it("keeps a worktree whose unpushed branch is not on the remote held", async () => {
    const { cache, work } = await heldWork();

    writeFileSync(join(work, "b.txt"), "two\n");
    execFileSync("git", ["add", "."], { cwd: work });
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "--quiet", "-m", "local"], { cwd: work });

    assert.match((await cache.releaseWhenNothingUnsaved(work)) ?? "", /could not be fetched/);
    assert.notEqual(await cache.heldReason(work), null);
  });

  it("releases a worktree whose branch was pushed", async () => {
    const { cache, work } = await heldWork();

    commitIn(work, "b.txt");
    execFileSync("git", ["push", "--quiet", "origin", "HEAD:powerloom/pbi-7"], { cwd: work });

    assert.equal(await cache.releaseWhenNothingUnsaved(work), null);
    assert.equal(await cache.heldReason(work), null);
  });

  it("keeps a pushed branch held when it has a commit after the push", async () => {
    const { cache, work } = await heldWork();

    commitIn(work, "b.txt");
    execFileSync("git", ["push", "--quiet", "origin", "HEAD:powerloom/pbi-7"], { cwd: work });
    commitIn(work, "c.txt");

    assert.match((await cache.releaseWhenNothingUnsaved(work)) ?? "", /1 commit/);
  });

  it("releases a worktree whose commits were merged into the base, though its branch is not on the remote", async () => {
    const { cache, work } = await heldWork();

    commitIn(work, "b.txt");
    execFileSync("git", ["push", "--quiet", "origin", "HEAD:main"], { cwd: work });

    assert.equal(await cache.releaseWhenNothingUnsaved(work), null);
    assert.equal(await cache.heldReason(work), null);
  });
});

function commitIn(work: string, file: string): void {
  writeFileSync(join(work, file), "two\n");
  execFileSync("git", ["add", "."], { cwd: work });
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "--quiet", "-m", file], { cwd: work });
}
