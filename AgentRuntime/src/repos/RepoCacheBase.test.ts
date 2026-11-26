import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { RepoCache } from "./RepoCache";

const AUTHOR = ["-c", "user.name=t", "-c", "user.email=t@t"];

// A remote with main, a release branch a hot-fix is built from, and a pull request's branch started from that release.
async function setUp() {
  const root = mkdtempSync(join(tmpdir(), "repo-base-"));
  const remote = join(root, "remote.git");
  const seed = join(root, "seed");
  const git = (args: string[], cwd?: string) => execFileSync("git", args, { cwd, stdio: "pipe" }).toString().trim();

  git(["init", "--quiet", "--bare", "-b", "main", remote]);
  git(["clone", "--quiet", remote, seed]);
  writeFileSync(join(seed, "a.txt"), "base\n");
  git(["add", "."], seed);
  git([...AUTHOR, "commit", "--quiet", "-m", "base"], seed);
  git(["push", "--quiet", "origin", "HEAD:main", "HEAD:Production/7.267"], seed);
  writeFileSync(join(seed, "fix.txt"), "fix\n");
  git(["add", "."], seed);
  git([...AUTHOR, "commit", "--quiet", "-m", "fix"], seed);
  git(["push", "--quiet", "origin", "HEAD:feature/26272-Free-Trial"], seed);

  const cache = new RepoCache({ root: join(root, "cache"), refreshMinutes: 30 });
  const repo = { name: "app", remoteUrl: remote, defaultBranch: "main" };

  await cache.acquire([repo]);

  return { root, cache, repo };
}

describe("RepoCache.fetchBase", () => {
  it("fetches a base other than the default so a kept pull request branch can be checked against it", async () => {
    const { root, cache, repo } = await setUp();
    const path = join(root, "work", "pr");

    await cache.openBranchWorktree(repo, "main", "feature/26272-Free-Trial", path);

    await assert.rejects(cache.controlFilesChangedSince(path, "Production/7.267"));

    await cache.fetchBase(repo, "Production/7.267");

    assert.deepEqual(await cache.controlFilesChangedSince(path, "Production/7.267"), []);
    assert.equal(await cache.isBasedOn(path, "Production/7.267"), true);
  });

  it("refuses a base the remote doesn't have, naming it", async () => {
    const { cache, repo } = await setUp();

    await assert.rejects(cache.fetchBase(repo, "release/26-7"), /The base branch release\/26-7 is not on the remote of app/);
  });
});
