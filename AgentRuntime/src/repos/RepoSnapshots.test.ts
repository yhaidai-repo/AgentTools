import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import type { SnapshotScreen } from "../models/SnapshotScreen";
import { RepoCache } from "./RepoCache";

const AUTHOR = ["-c", "user.name=t", "-c", "user.email=t@t"];
const PERSON = { name: "t", email: "t@t" };
const KEEP_ALL: SnapshotScreen = { maxBytes: 1024 * 1024, isSecret: async () => false };
// A screen like the agents' one: a secret by name, or by a key in its text.
const SECRETS: SnapshotScreen = { maxBytes: 1024 * 1024, isSecret: async (path, text) => path.endsWith(".env") || (await text()).includes("BEGIN PRIVATE KEY") };
const SMALL_FILES: SnapshotScreen = { maxBytes: 100, isSecret: async () => false };

interface Setup {
  root: string;
  cache: RepoCache;
  repo: { name: string; remoteUrl: string; defaultBranch: string };
  git: (args: string[], cwd?: string, input?: string) => string;
}

async function setUp(): Promise<Setup> {
  const root = mkdtempSync(join(tmpdir(), "repo-snapshots-"));
  const remote = join(root, "remote.git");
  const seed = join(root, "seed");
  const git = (args: string[], cwd?: string, input?: string) => execFileSync("git", ["-c", "core.autocrlf=false", ...args], { cwd, input, stdio: "pipe" }).toString().trim();

  git(["init", "--quiet", "--bare", "-b", "main", remote]);
  git(["clone", "--quiet", remote, seed]);
  writeFileSync(join(seed, "a.txt"), "base\n");
  writeFileSync(join(seed, ".gitignore"), "build/\n");
  git(["add", "."], seed);
  git([...AUTHOR, "commit", "--quiet", "-m", "base"], seed);
  git(["push", "--quiet", "origin", "HEAD:main"], seed);

  const cache = new RepoCache({ root: join(root, "cache"), refreshMinutes: 30 });
  const repo = { name: "app", remoteUrl: remote, defaultBranch: "main" };

  await cache.acquire([repo]);

  return { root, cache, repo, git };
}

async function branchWorktree(setup: Setup): Promise<{ path: string; head: string }> {
  const path = join(setup.root, "work");

  await setup.cache.openBranchWorktree(setup.repo, "main", "powerloom/pbi-1", path);
  writeFileSync(join(path, "b.txt"), "committed\n");

  const head = (await setup.cache.commitAll(path, "work", PERSON))!;

  return { path, head };
}

function write(folder: string, files: Record<string, string>): void {
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(join(folder, name, ".."), { recursive: true });
    writeFileSync(join(folder, name), text);
  }
}

function filesOf(setup: Setup, commit: string): string[] {
  return setup.git(["ls-tree", "-r", "--name-only", commit], join(setup.cache.root, "app")).split("\n").filter(Boolean).sort();
}

function showOf(setup: Setup, commit: string, path: string): string {
  return setup.git(["show", `${commit}:${path}`], join(setup.cache.root, "app"));
}

describe("RepoSnapshots.ofWorktree", () => {
  it("makes the edits and new files a commit on HEAD, leaving ignored files out", async () => {
    const setup = await setUp();
    const work = await branchWorktree(setup);

    write(work.path, { "a.txt": "edited\n", "src/new.ts": "export {};\n", "build/out.js": "ignored\n" });

    const snapshot = await setup.cache.snapshots.ofWorktree(work.path, KEEP_ALL);

    assert.equal(snapshot.base, work.head);
    assert.notEqual(snapshot.sha, work.head);
    assert.deepEqual(snapshot.leftOut, []);
    assert.deepEqual(filesOf(setup, snapshot.sha), [".gitignore", "a.txt", "b.txt", "src/new.ts"]);
    assert.equal(showOf(setup, snapshot.sha, "a.txt"), "edited");
    assert.equal(setup.git(["rev-parse", `${snapshot.sha}^`], work.path), work.head);
  });

  it("keeps the committed version of a secret edit and leaves a new secret out", async () => {
    const setup = await setUp();
    const work = await branchWorktree(setup);

    write(work.path, { "a.txt": "-----BEGIN PRIVATE KEY-----\nabc\n", ".env": "TOKEN=1\n", "c.txt": "fine\n" });

    const snapshot = await setup.cache.snapshots.ofWorktree(work.path, SECRETS);

    assert.deepEqual([...snapshot.leftOut].sort(), [".env", "a.txt"]);
    assert.deepEqual(filesOf(setup, snapshot.sha), [".gitignore", "a.txt", "b.txt", "c.txt"]);
    assert.equal(showOf(setup, snapshot.sha, "a.txt"), "base");
  });

  it("answers the same commit for the same edits and moves nothing in the worktree", async () => {
    const setup = await setUp();
    const work = await branchWorktree(setup);

    write(work.path, { "a.txt": "edited\n", "new.txt": "new\n" });
    setup.git(["add", "a.txt"], work.path);

    const status = setup.git(["status", "--porcelain"], work.path);
    const refs = setup.git(["for-each-ref"], join(setup.cache.root, "app"));
    const first = await setup.cache.snapshots.ofWorktree(work.path, KEEP_ALL);
    const second = await setup.cache.snapshots.ofWorktree(work.path, KEEP_ALL);

    assert.equal(first.sha, second.sha);
    assert.equal(setup.git(["status", "--porcelain"], work.path), status);
    assert.equal(setup.git(["rev-parse", "HEAD"], work.path), work.head);
    assert.equal(setup.git(["for-each-ref"], join(setup.cache.root, "app")), refs);
  });

  it("never hashes a file over the size limit into the clone, and keeps a big tracked file's committed version", async () => {
    const setup = await setUp();
    const work = await branchWorktree(setup);
    const big = "x".repeat(500);

    write(work.path, { "dump.bin": big, "b.txt": `${big}\n`, "small.txt": "fine\n" });

    const blob = setup.git(["hash-object", "--stdin"], work.path, big);
    const snapshot = await setup.cache.snapshots.ofWorktree(work.path, SMALL_FILES);

    assert.deepEqual([...snapshot.leftOut].sort(), ["b.txt", "dump.bin"]);
    assert.deepEqual(filesOf(setup, snapshot.sha), [".gitignore", "a.txt", "b.txt", "small.txt"]);
    assert.equal(showOf(setup, snapshot.sha, "b.txt"), "committed");
    assert.throws(() => setup.git(["cat-file", "-e", blob], join(setup.cache.root, "app")));
  });

  it("answers HEAD itself when nothing is edited, and leaves no temp index behind", async () => {
    const setup = await setUp();
    const work = await branchWorktree(setup);
    const tempsBefore = snapshotTemps();

    const snapshot = await setup.cache.snapshots.ofWorktree(work.path, KEEP_ALL);

    assert.equal(snapshot.sha, work.head);
    assert.deepEqual(snapshotTemps(), tempsBefore);
  });
});

describe("RepoSnapshots, a person's checkout", () => {
  it("fetches the checkout's branch without writing to its repo and snapshots its edits", async () => {
    const setup = await setUp();
    const person = join(setup.root, "person");

    setup.git(["clone", "--quiet", "--no-local", "-b", "main", join(setup.root, "remote.git"), person]);
    setup.git(["checkout", "--quiet", "-b", "feature/pc"], person);
    write(person, { "pc.txt": "committed on the PC\n" });
    setup.git(["add", "."], person);
    setup.git([...AUTHOR, "commit", "--quiet", "-m", "pc"], person);
    write(person, { "a.txt": "uncommitted\n", "build/out.js": "ignored\n", "local.txt": "only excluded locally\n" });
    writeFileSync(join(person, ".git", "info", "exclude"), "local.txt\n");

    const status = setup.git(["status", "--porcelain"], person);
    const gitDirBefore = treeStamp(join(person, ".git"));
    const head = await setup.cache.snapshots.fetchPcBranch(setup.repo, join(person, ".git"), "feature/pc");
    const snapshot = await setup.cache.snapshots.ofPcCheckout(setup.repo, { workTree: person, excludesFile: join(person, ".git", "info", "exclude"), autocrlf: null }, head, KEEP_ALL);

    assert.equal(head, setup.git(["rev-parse", "HEAD"], person));
    assert.deepEqual(filesOf(setup, snapshot.sha), [".gitignore", "a.txt", "pc.txt"]);
    assert.equal(showOf(setup, snapshot.sha, "a.txt"), "uncommitted");
    assert.deepEqual(treeStamp(join(person, ".git")), gitDirBefore);
    assert.equal(setup.git(["status", "--porcelain"], person), status);
  });

  it("reads CRLF files of a checkout with core.autocrlf as unchanged", async () => {
    const setup = await setUp();
    const person = join(setup.root, "person");

    setup.git(["clone", "--quiet", "--no-local", "-b", "main", join(setup.root, "remote.git"), person]);
    writeFileSync(join(person, "a.txt"), "base\r\n");

    const head = await setup.cache.snapshots.fetchPcBranch(setup.repo, join(person, ".git"), "main");
    const snapshot = await setup.cache.snapshots.ofPcCheckout(setup.repo, { workTree: person, excludesFile: join(person, ".git", "info", "exclude"), autocrlf: "true" }, head, KEEP_ALL);

    assert.equal(snapshot.sha, head);
  });

  it("refuses a branch name that git would read as an option", async () => {
    const setup = await setUp();

    await assert.rejects(setup.cache.snapshots.fetchPcBranch(setup.repo, join(setup.root, "seed", ".git"), "--upload-pack=x"), /Not a branch name/);
  });
});

function snapshotTemps(): string[] {
  return readdirSync(tmpdir()).filter((name) => name.startsWith("worktree-snapshot-")).sort();
}

// Every file under a folder with its size and change time: a write anywhere shows.
function treeStamp(folder: string): string[] {
  return readdirSync(folder, { recursive: true, encoding: "utf8" }).sort().map((name) => {
    const stat = statSync(join(folder, name));

    return stat.isFile() ? `${name}:${stat.size}:${stat.mtimeMs}:${readFileSync(join(folder, name)).length}` : name;
  });
}
