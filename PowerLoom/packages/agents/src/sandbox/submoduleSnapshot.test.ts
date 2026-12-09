import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { restoreSnapshotOf, snapshotOf, workspaceSnapshot } from "./repoSnapshot";
import { surveySubmodules } from "./submoduleArchives";
import { recordSubmoduleNotes } from "./submoduleNotes";
import { tarMembersOf } from "./tarMembersOf";

const root = mkdtempSync(join(tmpdir(), "submodule-snapshot-"));
const cacheRoot = join(root, "cache");
const shared = join(root, "shared-origin");
const GIT_IDENTITY = ["-c", "user.name=Test", "-c", "user.email=test@example.com", "-c", "commit.gpgSign=false"];

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", [...GIT_IDENTITY, "-c", "protocol.file.allow=always", ...args], { cwd, encoding: "utf8" });
}

function commitSymlink(repo: string, file: string, target: string): void {
  const blob = execFileSync("git", ["hash-object", "-w", "--stdin"], { cwd: repo, encoding: "utf8", input: target }).trim();

  git(repo, "update-index", "--add", "--cacheinfo", `120000,${blob},${file}`);
  git(repo, "commit", "-q", "-m", `link ${file}`);
}

function commitFile(repo: string, file: string, text: string): void {
  mkdirSync(join(repo, file, ".."), { recursive: true });
  writeFileSync(join(repo, file), text);
  git(repo, "add", "-A");
  git(repo, "commit", "-q", "-m", `add ${file}`);
}

// A cached clone `orders-api` with a submodule `libs/shared` initialised in it, and one `libs/other` declared but never initialised.
function cloneWithSubmodules(): void {
  mkdirSync(shared, { recursive: true });
  git(shared, "init", "-q");
  commitFile(shared, "Shared.cs", "class Shared {}");
  commitFile(shared, "inner/Util.cs", "class Util {}");
  commitFile(shared, ".npmrc", "registry=https://feed.example.com/");
  commitFile(shared, "deploy/config.txt", "GITHUB_TOKEN=ghp_abcdefghijklmnopqrstuvwxyz0123456789");
  commitFile(shared, "big/data.bin", "x".repeat(1024 * 1024 + 1));
  commitSymlink(shared, "link-out", "../../outside");

  const repo = join(cacheRoot, "orders-api");

  mkdirSync(repo, { recursive: true });
  git(repo, "init", "-q");
  commitFile(repo, "src/App.cs", "class App {}");
  git(repo, "submodule", "add", "-q", shared, "libs/shared");
  git(repo, "submodule", "add", "-q", shared, "libs/other");
  git(repo, "commit", "-q", "-m", "submodules");
  git(repo, "submodule", "deinit", "-q", "-f", "libs/other");
}

before(cloneWithSubmodules);
after(() => rmSync(root, { recursive: true, force: true }));

describe("snapshotOf with submodules", () => {
  it("copies an initialised submodule's files from the cache into its folder, never its .git", async () => {
    const snapshot = await snapshotOf(cacheRoot, null, "orders-api");
    const files = await tarMembersOf(snapshot.tar);

    assert.ok(files.includes("libs/shared/Shared.cs"));
    assert.ok(files.includes("libs/shared/inner/Util.cs"));
    assert.ok(files.includes("src/App.cs"));
    assert.ok(files.includes(".gitmodules"));
    assert.deepEqual(files.filter((file) => file.endsWith(".git") || file.includes("/.git/")), []);
  });

  it("leaves out of a submodule the files that hold a secret by name or text, the files too big to check and the links", async () => {
    const snapshot = await snapshotOf(cacheRoot, null, "orders-api");
    const files = await tarMembersOf(snapshot.tar);

    assert.deepEqual(snapshot.submodules.copies[0]!.leftOut, ["big/data.bin", "deploy/config.txt", ".npmrc", "link-out"].sort());
    assert.deepEqual(files.filter((file) => /npmrc|config\.txt|data\.bin|link-out/.test(file)), []);
    assert.ok(files.includes("libs/shared/Shared.cs"));
  });

  it("tells the agent how many files of a submodule were left out", async () => {
    const notes = { submoduleNotes: [] as string[] };

    const snapshot = await snapshotOf(cacheRoot, null, "orders-api");

    await tarMembersOf(snapshot.tar);
    recordSubmoduleNotes(notes as never, "orders-api", snapshot.submodules);

    assert.match(notes.submoduleNotes.join("\n"), /orders-api\/libs\/shared: 4 file\(s\) left out of the copy/);
  });

  it("screens the .planning and .claude folders of a cached checkout, a sibling and a restore copy too, and follows no link out", async () => {
    const plain = join(cacheRoot, "screened");

    mkdirSync(join(plain, ".claude"), { recursive: true });
    mkdirSync(join(plain, ".planning"), { recursive: true });
    writeFileSync(join(plain, ".claude", "settings.json"), "{}");
    writeFileSync(join(plain, ".claude", ".mcp.json"), "{}");
    writeFileSync(join(plain, ".planning", "notes.md"), "Authorization: Basic dXNlcjpwYXNzd29yZDEyMw==");
    writeFileSync(join(plain, "keep.txt"), "k");

    const cached = await tarMembersOf((await snapshotOf(cacheRoot, null, "screened")).tar);
    const restore = await tarMembersOf(await restoreSnapshotOf(cacheRoot, "screened"));
    const sibling = await tarMembersOf(await workspaceSnapshot(cacheRoot, ["screened"]));

    assert.deepEqual(cached, [".claude/settings.json", "keep.txt"]);
    assert.deepEqual(restore, cached);
    assert.deepEqual(sibling, ["screened/.claude/settings.json", "screened/keep.txt"]);
  });

  it("copies it into the run's worktree copy too, where its folder is empty", async () => {
    const worktree = join(root, "worktree");

    mkdirSync(join(worktree, "libs/shared"), { recursive: true });
    writeFileSync(join(worktree, "Own.cs"), "class Own {}");

    const files = await tarMembersOf((await snapshotOf(cacheRoot, { repo: "orders-api", path: worktree }, "orders-api")).tar);

    assert.deepEqual(files, ["Own.cs", "libs/shared/Shared.cs", "libs/shared/inner/Util.cs"]);
  });

  it("names a submodule the cache has not initialised as left empty and copies nothing for it", async () => {
    const snapshot = await snapshotOf(cacheRoot, null, "orders-api");

    assert.deepEqual(snapshot.submodules.empty, ["libs/other"]);
    assert.deepEqual(snapshot.submodules.copies.map((copy) => copy.path), ["libs/shared"]);
    assert.deepEqual((await tarMembersOf(snapshot.tar)).filter((file) => file.startsWith("libs/other/")), []);
  });

  it("screens a submodule once, and again when its screened tree is gone from the git dir", async () => {
    const clone = join(cacheRoot, "orders-api");
    const first = (await surveySubmodules(clone)).copies[0]!;
    const second = (await surveySubmodules(clone)).copies[0]!;

    assert.equal(second.tree, first.tree);

    const object = join(first.gitDir, "objects", first.tree.slice(0, 2), first.tree.slice(2));

    rmSync(object, { force: true });

    const third = (await surveySubmodules(clone)).copies[0]!;

    assert.equal(third.tree, first.tree);
    assert.deepEqual(third.leftOut, first.leftOut);
    assert.ok(existsSync(object));
  });

  it("pins the commit the clone's checkout names", async () => {
    const pinned = git(shared, "rev-parse", "HEAD").trim();
    const snapshot = await snapshotOf(cacheRoot, null, "orders-api");

    assert.equal(snapshot.submodules.copies[0]!.commit, pinned);
  });

  it("puts the submodule files in a restore's copy of the repo, and under the repo's folder beside its siblings", async () => {
    const alone = await tarMembersOf(await restoreSnapshotOf(cacheRoot, "orders-api"));
    const beside = await tarMembersOf(await workspaceSnapshot(cacheRoot, ["orders-api"]));

    assert.ok(alone.includes("libs/shared/Shared.cs"));
    assert.deepEqual(alone.filter((file) => /npmrc|config\.txt/.test(file)), []);
    assert.ok(beside.includes("orders-api/libs/shared/Shared.cs"));
    assert.deepEqual(beside.filter((file) => file.includes(".git/") || file.endsWith("/.git")), []);
  });

  it("copies a repo without .gitmodules as before", async () => {
    mkdirSync(join(cacheRoot, "plain"), { recursive: true });
    writeFileSync(join(cacheRoot, "plain", "a.txt"), "a");

    const snapshot = await snapshotOf(cacheRoot, null, "plain");

    assert.deepEqual(await tarMembersOf(snapshot.tar), ["a.txt"]);
    assert.deepEqual(snapshot.submodules, { copies: [], empty: [] });
  });
});
