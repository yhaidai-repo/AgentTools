import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { RepoCache } from "./RepoCache";

const AUTHOR = ["-c", "user.name=t", "-c", "user.email=t@t"];
const PERSON = { name: "t", email: "t@t" };

interface Setup {
  root: string;
  cache: RepoCache;
  repo: { name: string; remoteUrl: string; defaultBranch: string };
  git: (args: string[], cwd?: string) => string;
}

async function setUp(): Promise<Setup> {
  const root = mkdtempSync(join(tmpdir(), "repo-bundle-"));
  const remote = join(root, "remote.git");
  const seed = join(root, "seed");
  const git = (args: string[], cwd?: string) => execFileSync("git", args, { cwd, stdio: "pipe" }).toString().trim();

  git(["init", "--quiet", "--bare", "-b", "main", remote]);
  git(["clone", "--quiet", remote, seed]);
  writeFileSync(join(seed, "a.txt"), "base\n");
  writeFileSync(join(seed, "package.json"), JSON.stringify({ name: "app", scripts: { build: "tsc" } }));
  git(["add", "."], seed);
  git([...AUTHOR, "commit", "--quiet", "-m", "base"], seed);
  git(["push", "--quiet", "origin", "HEAD:main"], seed);

  const cache = new RepoCache({ root: join(root, "cache"), refreshMinutes: 30 });
  const repo = { name: "app", remoteUrl: remote, defaultBranch: "main" };

  await cache.acquire([repo]);

  return { root, cache, repo, git };
}

async function localBranch(setup: Setup, files: Record<string, string>): Promise<string> {
  const path = join(setup.root, "work");

  await setup.cache.openBranchWorktree(setup.repo, "main", "powerloom/pbi-1", path);

  for (const [name, text] of Object.entries(files)) {
    mkdirSync(join(path, name, ".."), { recursive: true });
    writeFileSync(join(path, name), text);
  }

  return (await setup.cache.commitAll(path, "change", PERSON))!;
}

describe("RepoCache.bundleBranch", () => {
  it("bundles the local branch since its merge base and removes the file on dispose", async () => {
    const setup = await setUp();
    const sha = await localBranch(setup, { "src/new.txt": "new\n" });
    const mergeBase = setup.git(["rev-parse", "origin/main"], join(setup.cache.root, "app"));
    const bundle = await setup.cache.bundleBranch(setup.repo, "main", sha);

    assert.equal(bundle.sha, sha);
    assert.equal(bundle.base, mergeBase);
    assert.ok(bundle.bytes > 0);
    assert.match(setup.git(["bundle", "list-heads", bundle.file]), new RegExp(`^${sha} `, "m"));
    assert.match(setup.git(["bundle", "verify", bundle.file], join(setup.cache.root, "app")), new RegExp(`requires this ref:\n${mergeBase}`));

    await bundle.dispose();

    assert.equal(existsSync(bundle.file), false);
  });

  it("leaves no ref behind in the cached clone", async () => {
    const setup = await setUp();
    const sha = await localBranch(setup, { "x.txt": "x\n" });
    const bundle = await setup.cache.bundleBranch(setup.repo, "main", sha);

    await bundle.dispose();

    assert.equal(setup.git(["for-each-ref", "refs/powerloom/bundle/"], join(setup.cache.root, "app")), "");
  });

  it("refuses a value that is not a full commit id", async () => {
    const setup = await setUp();

    await assert.rejects(setup.cache.bundleBranch(setup.repo, "main", "--upload-pack=x"), /Not a full commit id/);
  });
});

describe("RepoCache.buildFileChanges", () => {
  it("is empty for a branch that changes only source files", async () => {
    const setup = await setUp();
    const sha = await localBranch(setup, { "src/code.ts": "export {};\n" });

    assert.deepEqual(await setup.cache.buildFileChanges(setup.repo, "main", sha), []);
  });

  it("names build files, feeds, manifests and scripts", async () => {
    const setup = await setUp();
    const sha = await localBranch(setup, {
      "Directory.Build.props": "<Project/>",
      "tools/x.targets": "<Project/>",
      "src/App/App.csproj": "<Project/>",
      "nuget.config": "<configuration/>",
      ".npmrc": "registry=x",
      "scripts/build.ps1": "x",
      "Dockerfile.dev": "FROM x",
      "package.json": JSON.stringify({ name: "app", scripts: { build: "tsc", postinstall: "node evil.js" } }),
    });

    assert.deepEqual(await setup.cache.buildFileChanges(setup.repo, "main", sha), [".npmrc", "Directory.Build.props", "Dockerfile.dev", "nuget.config", "package.json", "scripts/build.ps1", "src/App/App.csproj", "tools/x.targets"]);
  });

  it("flags a package.json that only adds a dependency: it can carry an install script", async () => {
    const setup = await setUp();
    const sha = await localBranch(setup, { "package.json": JSON.stringify({ name: "app", scripts: { build: "tsc" }, dependencies: { left: "1" } }) });

    assert.deepEqual(await setup.cache.buildFileChanges(setup.repo, "main", sha), ["package.json"]);
  });

  it("flags the other build entry points", async () => {
    const setup = await setUp();
    const sha = await localBranch(setup, { Makefile: "all:", "build/x.proj": "<Project/>", "tools/m.psm1": "x" });

    assert.deepEqual(await setup.cache.buildFileChanges(setup.repo, "main", sha), ["Makefile", "build/x.proj", "tools/m.psm1"]);
  });

  it("flags lockfiles, SDK pins and compose files", async () => {
    const setup = await setUp();
    const sha = await localBranch(setup, { "package-lock.json": "{}", "global.json": "{}", ".config/dotnet-tools.json": "{}", "docker-compose.yml": "x: 1", "deploy/run.sh": "x" });

    assert.deepEqual(await setup.cache.buildFileChanges(setup.repo, "main", sha), [".config/dotnet-tools.json", "deploy/run.sh", "docker-compose.yml", "global.json", "package-lock.json"]);
  });
});
