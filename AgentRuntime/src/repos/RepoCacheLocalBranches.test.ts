import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { GitRefReader } from "./GitRefReader";
import { RepoCache } from "./RepoCache";
import { createRepoTools } from "./repoTools";

const AUTHOR = ["-c", "user.name=t", "-c", "user.email=t@t"];
const PERSON = { name: "t", email: "t@t" };

interface Setup {
  root: string;
  seed: string;
  cache: RepoCache;
  repo: { name: string; remoteUrl: string; defaultBranch: string };
  git: (args: string[], cwd?: string) => string;
  tool: (name: string, input: Record<string, unknown>) => Promise<{ text: string }>;
}

async function setUp(): Promise<Setup> {
  const root = mkdtempSync(join(tmpdir(), "repo-local-"));
  const remote = join(root, "remote.git");
  const seed = join(root, "seed");
  const git = (args: string[], cwd?: string) => execFileSync("git", args, { cwd, stdio: "pipe" }).toString().trim();

  git(["init", "--quiet", "--bare", "-b", "main", remote]);
  git(["clone", "--quiet", remote, seed]);
  writeFileSync(join(seed, "a.txt"), "base\n");
  git(["add", "."], seed);
  git([...AUTHOR, "commit", "--quiet", "-m", "base"], seed);
  git(["push", "--quiet", "origin", "HEAD:main"], seed);

  const cache = new RepoCache({ root: join(root, "cache"), refreshMinutes: 30 });
  const repo = { name: "app", remoteUrl: remote, defaultBranch: "main" };
  const tools = new Map(createRepoTools({ root: cache.root, repos: ["app"], refs: cache.refs }).map((tool) => [tool.name, tool.handler as never]));

  await cache.acquire([repo]);

  return { root, seed, cache, repo, git, tool: (name, input) => (tools.get(name) as any)(input) };
}

function workPath(setup: Setup, branch: string): string {
  return join(setup.root, "work", branch.replace(/\W/g, "_"));
}

async function commitLocally(setup: Setup, branch: string, file: string): Promise<string> {
  const path = workPath(setup, branch);

  await setup.cache.openBranchWorktree(setup.repo, "main", branch, path);
  writeFileSync(join(path, file), `${file}\n`);

  return (await setup.cache.commitAll(path, `add ${file}`, PERSON))!;
}

function commitInSeed(setup: Setup, file: string, target: string): string {
  writeFileSync(join(setup.seed, file), `${file}\n`);
  setup.git(["add", "."], setup.seed);
  setup.git([...AUTHOR, "commit", "--quiet", "-m", `add ${file}`], setup.seed);
  setup.git(["push", "--quiet", "origin", `HEAD:${target}`], setup.seed);

  return setup.git(["rev-parse", "HEAD"], setup.seed);
}

function startSeedBranch(setup: Setup, branch: string): void {
  setup.git(["fetch", "--quiet", "origin"], setup.seed);
  setup.git(["switch", "--quiet", "-C", branch, "origin/main"], setup.seed);
}

describe("code tools reading local branches", () => {
  it("reads a branch only the cache has, and says it is not pushed", async () => {
    const setup = await setUp();
    const commit = await commitLocally(setup, "powerloom/pbi-1", "local.txt");
    const read = await setup.tool("read_file", { path: "app/local.txt", ref: "powerloom/pbi-1", offset: 0 });
    const listed = await setup.tool("list_branches", { repo: "app", filter: "" });

    assert.match(read.text, new RegExp(`^\\[app@powerloom/pbi-1 \\(local, not pushed\\) ${commit.slice(0, 10)}\\]\\n1: local\\.txt`));
    assert.match(listed.text, /^powerloom\/pbi-1 \(local, not pushed\)$/m);
  });

  for (const branch of ["feat", "powerloom/pbi-3"]) {
    it(`reads the local branch when it is ahead of origin (${branch})`, async () => {
      const setup = await setUp();

      await commitLocally(setup, branch, "one.txt");

      const path = workPath(setup, branch);

      await setup.cache.pushBranch(path, branch);
      writeFileSync(join(path, "two.txt"), "two\n");

      const tip = (await setup.cache.commitAll(path, "two", PERSON))!;
      const resolved = await setup.cache.refs.resolve("app", branch);

      assert.equal(resolved.commit, tip);
      assert.equal(resolved.note, "local, not pushed");
      assert.match((await setup.tool("list_branches", { repo: "app", filter: branch })).text, new RegExp(`^${branch}$`, "m"));
    });

    it(`reads origin when it is ahead of the local branch (${branch})`, async () => {
      const setup = await setUp();
      const first = await commitLocally(setup, branch, "one.txt");

      setup.git(["push", "--quiet", "origin", `${first}:refs/heads/${branch}`], join(setup.cache.root, "app"));
      startSeedBranch(setup, branch);
      setup.git(["pull", "--quiet", "origin", branch], setup.seed);

      const remoteTip = commitInSeed(setup, "two.txt", `refs/heads/${branch}`);
      const resolved = await setup.cache.refs.resolve("app", branch);

      assert.equal(resolved.commit, remoteTip);
      assert.equal(resolved.note, undefined);
    });

    it(`reads the local branch of a diverged one and warns (${branch})`, async () => {
      const setup = await setUp();
      const local = await commitLocally(setup, branch, "local.txt");

      startSeedBranch(setup, branch);
      commitInSeed(setup, "remote.txt", `refs/heads/${branch}`);

      const read = await setup.tool("read_file", { path: "app/local.txt", ref: branch, offset: 0 });
      const resolved = await setup.cache.refs.resolve("app", branch);

      assert.equal(resolved.commit, local);
      assert.match(read.text, /^\[app@\S+ \(local, diverged from origin\) [0-9a-f]{10}\]/);
    });

    it(`reads either when local and origin are at the same commit (${branch})`, async () => {
      const setup = await setUp();
      const local = await commitLocally(setup, branch, "one.txt");

      await setup.cache.pushBranch(workPath(setup, branch), branch);

      const resolved = await setup.cache.refs.resolve("app", branch);

      assert.equal(resolved.commit, local);
      assert.equal(resolved.note, undefined);
    });
  }

  it("reads a local branch with the note when the remote can't be reached, and throws without a local branch", async () => {
    const setup = await setUp();
    const local = await commitLocally(setup, "powerloom/pbi-4", "one.txt");

    renameSync(join(setup.root, "remote.git"), join(setup.root, "gone.git"));

    const resolved = await setup.cache.refs.resolve("app", "powerloom/pbi-4");
    const listed = await setup.tool("list_branches", { repo: "app", filter: "" });

    assert.equal(resolved.commit, local);
    assert.equal(resolved.note, "local, remote unreachable");
    assert.equal(listed.text, "powerloom/pbi-4 (local, remote unreachable)");
    await assert.rejects(setup.cache.refs.resolve("app", "no-local-copy"));
  });

  it("throws when the remote can't be reached and no local branch is there to list", async () => {
    const setup = await setUp();

    renameSync(join(setup.root, "remote.git"), join(setup.root, "gone.git"));
    await assert.rejects(setup.tool("list_branches", { repo: "app", filter: "" }));
  });

  it("takes the default branch as the checkout, not as a local change", async () => {
    const setup = await setUp();
    const resolved = await setup.cache.refs.resolve("app", "main");
    const listed = await setup.tool("list_branches", { repo: "app", filter: "" });

    assert.equal(resolved.note, undefined);
    assert.equal(listed.text, "main");
  });

  it("names a pending import in the error when neither the local nor the remote branch exists", async () => {
    const setup = await setUp();
    const record = { repo: "app", runId: "run-5", branch: "powerloom/pbi-5", base: "x", worktree: "w", runRepo: "r", objectsDir: "o", checkout: "c" };

    mkdirSync(join(setup.cache.root, ".run-records"), { recursive: true });
    writeFileSync(join(setup.cache.root, ".run-records", "run-5--app.json"), JSON.stringify(record));
    await assert.rejects(setup.cache.refs.resolve("app", "powerloom/pbi-5"), /Note on powerloom\/pbi-5: run run-5: commits aren't in PowerLoom yet/);
  });

  it("rethrows a failure of merge-base that is not 'not an ancestor'", async () => {
    const git = async (args: string[]) => {
      if (args[0] === "rev-parse" && args.includes("--quiet")) return "";
      if (args[0] === "symbolic-ref") return "main\n";
      if (args[0] === "rev-parse") return args[2].startsWith("refs/heads/") ? "aaa\n" : "bbb\n";
      if (args[0] === "merge-base") throw new Error("git merge-base: exit code 128: bad object");

      return "";
    };

    await assert.rejects(new GitRefReader("/nowhere", git).resolve("app", "feat"), /exit code 128/);
  });

  it("is unchanged for a branch the cache has not got locally", async () => {
    const setup = await setUp();

    startSeedBranch(setup, "remote-only");

    const remoteTip = commitInSeed(setup, "r.txt", "refs/heads/remote-only");
    const resolved = await setup.cache.refs.resolve("app", "remote-only");

    assert.equal(resolved.commit, remoteTip);
    assert.equal(resolved.note, undefined);
    await assert.rejects(setup.cache.refs.resolve("app", "nowhere"), /couldn't find remote ref/);
  });

  it("says a run's commits are not imported yet, and reads on", async () => {
    const setup = await setUp();
    const commit = await commitLocally(setup, "powerloom/pbi-2", "x.txt");
    const record = { repo: "app", runId: "run-9", branch: "powerloom/pbi-2", base: commit, worktree: "w", runRepo: "r", objectsDir: "o", checkout: "c" };

    mkdirSync(join(setup.cache.root, ".run-records"), { recursive: true });
    writeFileSync(join(setup.cache.root, ".run-records", "run-9--app.json"), JSON.stringify(record));

    const read = await setup.tool("read_file", { path: "app/x.txt", ref: "powerloom/pbi-2", offset: 0 });

    assert.equal((await setup.cache.pendingRunImport(setup.repo, "powerloom/pbi-2")).length, 1);
    assert.deepEqual(await setup.cache.pendingRunImport(setup.repo, "other"), []);
    assert.match(read.text, /Note on powerloom\/pbi-2: run run-9: commits aren't in PowerLoom yet/);
    assert.match(read.text, /1: x\.txt/);
  });
});

describe("RepoCache.checkoutBranchHead", () => {
  it("checks a pinned local commit out detached with the merge-base against the fetched base", async () => {
    const setup = await setUp();
    const baseTip = setup.git(["rev-parse", "HEAD"], setup.seed);
    const pinned = await commitLocally(setup, "feat", "local.txt");

    commitInSeed(setup, "later.txt", "refs/heads/main");

    const path = join(setup.root, "review", "app");
    const checkout = await setup.cache.checkoutBranchHead(setup.repo, { sourceCommit: pinned, base: "main" }, path);

    assert.equal(checkout.mergeBase, baseTip);
    assert.equal(checkout.sourceCommit, pinned);
    assert.notEqual(checkout.targetCommit, baseTip);
    assert.equal(readFileSync(join(path, "local.txt"), "utf8").trim(), "local.txt");
    assert.equal(setup.git(["rev-parse", "--abbrev-ref", "HEAD"], path), "HEAD");

    await setup.cache.removeCheckout(setup.repo, path);
  });

  it("leaves a held worktree as it is", async () => {
    const setup = await setUp();
    const pinned = await commitLocally(setup, "feat", "local.txt");
    const held = workPath(setup, "feat");

    const clone = join(setup.cache.root, "app");
    const branchBefore = setup.git(["rev-parse", "refs/heads/feat"], clone);
    const headBefore = setup.git(["rev-parse", "HEAD"], held);

    await setup.cache.holdWorktree(held, "held by HT-1");
    await assert.rejects(setup.cache.checkoutBranchHead(setup.repo, { sourceCommit: pinned, base: "main" }, held), /is held/);
    await setup.cache.refs.resolve("app", "feat");
    await setup.tool("read_file", { path: "app/local.txt", ref: "feat", offset: 0 });

    assert.equal(existsSync(join(held, "local.txt")), true);
    assert.equal(await setup.cache.heldReason(held), "held by HT-1");
    assert.equal(setup.git(["rev-parse", "refs/heads/feat"], clone), branchBefore);
    assert.equal(setup.git(["rev-parse", "HEAD"], held), headBefore);
  });
});
