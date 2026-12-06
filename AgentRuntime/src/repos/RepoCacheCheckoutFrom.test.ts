import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { RepoCache } from "./RepoCache";

describe("RepoCache.checkoutPullRequest from a folder", () => {
  it("reads a branch only the folder's checkout has, which the repo's origin lacks", async () => {
    const root = mkdtempSync(join(tmpdir(), "repo-from-"));
    const remote = join(root, "remote.git");
    const checkout = join(root, "checkout");
    const git = (args: string[], cwd?: string) => execFileSync("git", args, { cwd, stdio: "pipe" }).toString().trim();
    const commit = (message: string) => git(["-c", "user.name=t", "-c", "user.email=t@t", "commit", "--quiet", "-am", message], checkout);

    git(["init", "--quiet", "--bare", "-b", "main", remote]);
    git(["clone", "--quiet", remote, checkout]);
    writeFileSync(join(checkout, "a.txt"), "one\n");
    git(["add", "."], checkout);
    commit("first");
    git(["push", "--quiet", "origin", "HEAD:main"], checkout);
    git(["checkout", "--quiet", "-b", "feature/unpushed"], checkout);
    writeFileSync(join(checkout, "a.txt"), "two\n");
    commit("unpushed");

    const cache = new RepoCache({ root: join(root, "cache"), refreshMinutes: 30 });
    const repo = { name: "app", remoteUrl: remote, defaultBranch: "main" };
    const pr = { id: 9000001, sourceRef: "refs/heads/feature/unpushed", targetRef: "refs/heads/main" };
    const path = join(root, "review", "app");

    await cache.acquire([repo]);

    await assert.rejects(cache.checkoutPullRequest(repo, pr, path));

    const reviewed = await cache.checkoutPullRequest(repo, pr, path, checkout);

    assert.equal(reviewed.sourceCommit, git(["rev-parse", "feature/unpushed"], checkout));
    assert.equal(readFileSync(join(path, "a.txt"), "utf8").trim(), "two");
  });
});
