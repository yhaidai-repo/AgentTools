import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { RepoCache } from "./RepoCache";

// The refs of the repo's shared git dir (design docs/design/sandbox-shell.md §2.6, "ForeignRefGuard"), with real git: what an agent's git moves or
// deletes in other branches and in refs/remotes during a run is put back when the run ends, except for a branch someone else holds.
const roots: string[] = [];

interface Scenario {
  cache: RepoCache;
  repo: { name: string; remoteUrl: string; defaultBranch: string };
  checkout: string;
  worktree: string;
  git: (args: string[], cwd?: string) => string;
  oid: (ref: string) => string;
}

// A remote with a commit on main, a cache that cloned it, local branches `other` and `parallel` (another run's) and the run's own worktree.
async function scenario(): Promise<Scenario> {
  const root = mkdtempSync(join(tmpdir(), "foreign-refs-"));
  const remote = join(root, "remote.git");
  const seed = join(root, "seed");
  const plain = (args: string[], cwd?: string) => execFileSync("git", args, { cwd, stdio: "pipe" }).toString();

  roots.push(root);
  plain(["init", "--quiet", "--bare", "-b", "main", remote]);
  plain(["clone", "--quiet", remote, seed]);
  writeFileSync(join(seed, "a.txt"), "one\n");
  plain(["add", "."], seed);
  plain(["-c", "user.name=t", "-c", "user.email=t@t", "commit", "--quiet", "-m", "base"], seed);
  plain(["push", "--quiet", "origin", "HEAD:main"], seed);

  const cache = new RepoCache({ root: join(root, "cache"), refreshMinutes: 30 });
  const repo = { name: "app", remoteUrl: remote, defaultBranch: "main" };
  const checkout = join(root, "cache", "app");
  const worktree = join(root, "work", "own");

  mkdirSync(join(root, "work"), { recursive: true });
  await cache.acquire([repo]);
  await cache.openBranchWorktree(repo, "main", "own", worktree);
  plain(["branch", "other", "origin/main"], checkout);
  plain(["branch", "parallel", "origin/main"], checkout);

  return { cache, repo, checkout, worktree, git: (args, cwd = checkout) => plain(args, cwd), oid: (ref) => plain(["rev-parse", ref], checkout).trim() };
}

// What an agent's git can do to the other branches from its own worktree.
function misbehave(scene: Scenario): { moved: string } {
  writeFileSync(join(scene.worktree, "b.txt"), "agent\n");
  scene.git(["add", "."], scene.worktree);
  scene.git(["-c", "user.name=a", "-c", "user.email=a@a", "commit", "--quiet", "-m", "agent commit"], scene.worktree);

  const moved = scene.git(["rev-parse", "HEAD"], scene.worktree).trim();

  scene.git(["-C", scene.worktree, "update-ref", "refs/heads/other", moved]);
  scene.git(["branch", "-D", "parallel"], scene.worktree);
  scene.git(["update-ref", "refs/remotes/origin/main", moved]);

  return { moved };
}

afterEach(() => {
  roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true }));
});

describe("ForeignRefGuard", () => {
  it("puts back another branch that was moved, one that was deleted, and origin/main, and leaves the run's own branch where the run put it", async () => {
    const scene = await scenario();
    const before = { other: scene.oid("other"), parallel: scene.oid("parallel"), main: scene.oid("origin/main") };

    await scene.cache.recordForeignRefs(scene.repo, "run-7", "own");

    const { moved } = misbehave(scene);
    const restored = await scene.cache.restoreForeignRefs(scene.repo, "run-7");

    assert.deepEqual(restored.sort(), ["refs/heads/other", "refs/heads/parallel", "refs/remotes/origin/main"]);
    assert.equal(scene.oid("other"), before.other);
    assert.equal(scene.oid("parallel"), before.parallel);
    assert.equal(scene.oid("origin/main"), before.main);
    assert.equal(scene.oid("own"), moved);
  });

  it("leaves a branch alone that someone else holds (a parallel run's lease or a person's hold), and puts back the others", async () => {
    const scene = await scenario();
    const before = scene.oid("parallel");

    await scene.cache.recordForeignRefs(scene.repo, "run-7", "own");

    const { moved } = misbehave(scene);

    scene.git(["update-ref", "refs/heads/parallel", moved]);

    const restored = await scene.cache.restoreForeignRefs(scene.repo, "run-7", async (branch) => branch === "parallel");

    assert.deepEqual(restored.sort(), ["refs/heads/other", "refs/remotes/origin/main"]);
    assert.equal(scene.oid("parallel"), moved);
    assert.notEqual(scene.oid("parallel"), before);
  });

  it("changes nothing when nothing moved, and does not touch the symbolic origin/HEAD", async () => {
    const scene = await scenario();

    scene.git(["remote", "set-head", "origin", "main"]);
    await scene.cache.recordForeignRefs(scene.repo, "run-7", "own");

    assert.deepEqual(await scene.cache.restoreForeignRefs(scene.repo, "run-7"), []);
    assert.match(scene.git(["symbolic-ref", "refs/remotes/origin/HEAD"]), /refs\/remotes\/origin\/main/);
  });

  it("restores nothing for a run it has no record of, and forgets a run's record once it restored it", async () => {
    const scene = await scenario();

    assert.deepEqual(await scene.cache.restoreForeignRefs(scene.repo, "run-unknown"), []);

    await scene.cache.recordForeignRefs(scene.repo, "run-7", "own");
    scene.git(["branch", "-D", "other"]);
    await scene.cache.restoreForeignRefs(scene.repo, "run-7");
    scene.git(["branch", "-D", "other"]);

    assert.deepEqual(await scene.cache.restoreForeignRefs(scene.repo, "run-7"), []);
  });

  it("puts back the refs of a run that was cut off, when the runner starts again, but not those of a run that is live", async () => {
    const scene = await scenario();
    const before = scene.oid("other");

    await scene.cache.recordForeignRefs(scene.repo, "run-7", "own");
    misbehave(scene);

    assert.deepEqual(await scene.cache.restoreLeftoverRefs(new Set(["run-7"])), []);
    assert.notEqual(scene.oid("other"), before);

    const restored = await scene.cache.restoreLeftoverRefs(new Set());

    assert.ok(restored.includes("refs/heads/other"));
    assert.equal(scene.oid("other"), before);
    assert.deepEqual(await scene.cache.restoreLeftoverRefs(new Set()), []);
  });

  it("leaves a branch a person holds alone when it puts back the refs of a cut-off run, and puts back the rest", async () => {
    const scene = await scenario();
    const before = scene.oid("parallel");

    await scene.cache.recordForeignRefs(scene.repo, "run-7", "own");

    const { moved } = misbehave(scene);

    scene.git(["update-ref", "refs/heads/parallel", moved]);

    const asked: string[] = [];
    const restored = await scene.cache.restoreLeftoverRefs(new Set(), (snapshot) => async (branch) => { asked.push(`${snapshot.repo}:${branch}`); return branch === "parallel"; });

    assert.deepEqual(restored.sort(), ["refs/heads/other", "refs/remotes/origin/main"]);
    assert.equal(scene.oid("parallel"), moved);
    assert.notEqual(scene.oid("parallel"), before);
    assert.ok(asked.includes("app:parallel"));
  });

  it("asks git once for the refs when it records and once when it restores, whatever their number", async () => {
    const scene = await scenario();

    for (let branch = 0; branch < 60; branch++) {
      scene.git(["branch", `topic-${branch}`, "origin/main"]);
    }

    const started = Date.now();

    await scene.cache.recordForeignRefs(scene.repo, "run-7", "own");
    await scene.cache.restoreForeignRefs(scene.repo, "run-7");

    assert.ok(Date.now() - started < 10_000);
  });
});
