import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { RepoCache } from "./RepoCache";

describe("RepoCache.checkoutCommit", () => {
  it("checks an earlier commit out as a worktree of its own, leaves the shared checkout as it is, and removes it with removeCheckout", async () => {
    const root = mkdtempSync(join(tmpdir(), "repo-commit-"));
    const remote = join(root, "remote.git");
    const seed = join(root, "seed");
    const git = (args: string[], cwd?: string) => execFileSync("git", args, { cwd, stdio: "pipe" }).toString().trim();

    git(["init", "--quiet", "--bare", "-b", "main", remote]);
    git(["clone", "--quiet", remote, seed]);
    writeFileSync(join(seed, "a.txt"), "one\n");
    git(["add", "."], seed);
    git(["-c", "user.name=t", "-c", "user.email=t@t", "commit", "--quiet", "-m", "first"], seed);

    const first = git(["rev-parse", "HEAD"], seed);

    writeFileSync(join(seed, "a.txt"), "two\n");
    git(["-c", "user.name=t", "-c", "user.email=t@t", "commit", "--quiet", "-am", "second"], seed);
    git(["push", "--quiet", "origin", "HEAD:main"], seed);

    const cache = new RepoCache({ root: join(root, "cache"), refreshMinutes: 30 });
    const repo = { name: "app", remoteUrl: remote, defaultBranch: "main" };
    const path = join(root, "base", "app");

    await cache.acquire([repo]);
    await cache.checkoutCommit(repo, first, path);

    assert.equal(readFileSync(join(path, "a.txt"), "utf8").trim(), "one");
    assert.equal(readFileSync(join(root, "cache", "app", "a.txt"), "utf8").trim(), "two");

    await cache.removeCheckout(repo, path);

    assert.equal(existsSync(path), false);
  });
});
