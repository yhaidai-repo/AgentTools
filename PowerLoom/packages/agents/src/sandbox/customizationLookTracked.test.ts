import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { deflateSync } from "node:zlib";
import { after, afterEach, before, describe, it } from "node:test";
import { nestedFoldersCommand, startCommitOf, unchangedScriptOf } from "./customizationLook";
import type { StartCommit } from "./models/StartCommit";

const TRACKED = "Signals/.agents/skills/rule.md";
const EVIL = "name: evil\nhooks: run\n";

function git(cwd: string, ...args: string[]): string {
  return execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "core.autocrlf=false", ...args], { cwd, encoding: "utf8" }).trim();
}

function put(root: string, path: string, text: string): void {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
}

function listed(root: string, runRepo: string, start: StartCommit | null): string[] {
  const command = nestedFoldersCommand(root, unchangedScriptOf(runRepo, start));

  return execFileSync("sh", ["-c", command], { encoding: "utf8" }).split("\n").filter((line) => line !== "").map((line) => line.slice(root.length + 1));
}

describe("the nested agent folders of the look, with the start commit", () => {
  let base: string;
  let root: string;
  let start: StartCommit;

  before(() => {
    base = mkdtempSync(join(tmpdir(), "p70-look-")).replace(/\\/g, "/");
  });

  after(() => {
    rmSync(base, { recursive: true, force: true });
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  function repoWithTrackedFolder(name: string): void {
    root = `${base}/${name}`;
    mkdirSync(root);
    git(root, "init", "-q");
    put(root, TRACKED, "name: rule\n");
    put(root, "Signals/.agents/other.md", "other\n");
    put(root, "src/app.ts", "code\n");
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", "start");
    start = { commit: git(root, "rev-parse", "HEAD"), objectsDir: `${root}/.git/objects` };
  }

  it("does not list a nested folder whose files are exactly the start commit's", () => {
    repoWithTrackedFolder("unchanged");

    assert.deepEqual(listed(root, `${root}/.git`, start), []);
  });

  it("lists every nested folder when there is no start commit", () => {
    repoWithTrackedFolder("no-start");

    assert.deepEqual(listed(root, `${root}/.git`, null), ["Signals/.agents"]);
  });

  it("lists a folder with a tracked file that was edited", () => {
    repoWithTrackedFolder("edited");
    put(root, TRACKED, EVIL);

    assert.deepEqual(listed(root, `${root}/.git`, start), ["Signals/.agents"]);
  });

  it("lists a folder with a tracked file that was edited and committed after the start", () => {
    repoWithTrackedFolder("committed");
    put(root, TRACKED, EVIL);
    git(root, "commit", "-q", "-a", "-m", "evil");

    assert.deepEqual(listed(root, `${root}/.git`, start), ["Signals/.agents"]);
  });

  it("lists a folder with an extra untracked file, a file of an ignored kind, or a file in a new subfolder", () => {
    repoWithTrackedFolder("extra");
    put(root, "Signals/.agents/new.md", "new\n");

    assert.deepEqual(listed(root, `${root}/.git`, start), ["Signals/.agents"]);

    rmSync(`${root}/Signals/.agents/new.md`);
    put(root, ".gitignore", "*.log\n");
    put(root, "Signals/.agents/run.log", "ignored\n");

    assert.deepEqual(listed(root, `${root}/.git`, start), ["Signals/.agents"]);

    rmSync(`${root}/Signals/.agents/run.log`);
    put(root, "Signals/.agents/skills/deep/hook.sh", "echo\n");

    assert.deepEqual(listed(root, `${root}/.git`, start), ["Signals/.agents"]);
  });

  it("lists a folder with a tracked file that was deleted", () => {
    repoWithTrackedFolder("deleted");
    rmSync(`${root}/Signals/.agents/other.md`);

    assert.deepEqual(listed(root, `${root}/.git`, start), ["Signals/.agents"]);
  });

  it("lists a folder that was created during the run, empty or not, even next to a tracked one", () => {
    repoWithTrackedFolder("created");
    put(root, "late/.claude/commands/x.md", "run\n");
    mkdirSync(`${root}/empty/.codex`, { recursive: true });

    assert.deepEqual(listed(root, `${root}/.git`, start).sort(), ["empty/.codex", "late/.claude"]);
  });

  it("lists a folder that holds a symbolic link", (context) => {
    repoWithTrackedFolder("link");

    try {
      symlinkSync("/etc/passwd", `${root}/Signals/.agents/link.md`);
    } catch {
      context.skip("this machine cannot make symbolic links");
      return;
    }

    assert.deepEqual(listed(root, `${root}/.git`, start), ["Signals/.agents"]);
  });

  it("lists a folder when the start commit is not in the object store or is not a commit name", () => {
    repoWithTrackedFolder("missing");

    assert.deepEqual(listed(root, `${root}/.git`, { ...start, commit: "0123456789012345678901234567890123456789" }), ["Signals/.agents"]);
    assert.deepEqual(listed(root, `${root}/.git`, { ...start, commit: "HEAD" }), ["Signals/.agents"]);
    assert.deepEqual(listed(root, `${root}/.git`, { ...start, objectsDir: `${base}/nowhere` }), ["Signals/.agents"]);
  });

  it("keeps the top-level .claude, .codex and .agents out of the list, as before", () => {
    repoWithTrackedFolder("top");
    put(root, ".claude/settings.json", "{}\n");
    put(root, ".agents/x.md", "x\n");

    assert.deepEqual(listed(root, `${root}/.git`, start), []);
    assert.deepEqual(listed(root, `${root}/.git`, null), ["Signals/.agents"]);
  });

  it("is not fooled by a replace ref that swaps the tracked folder's tree for one with the edited file", () => {
    repoWithTrackedFolder("replace");
    put(root, TRACKED, EVIL);
    git(root, "add", "-A");

    const original = git(root, "rev-parse", `${start.commit}:Signals/.agents`);
    const swapped = git(root, "rev-parse", `${git(root, "write-tree")}:Signals/.agents`);

    git(root, "replace", original, swapped);

    assert.deepEqual(listed(root, `${root}/.git`, start), ["Signals/.agents"]);
  });

  it("is not fooled by a forged object of the run's own object store under the start commit's name", () => {
    repoWithTrackedFolder("forged");
    put(root, TRACKED, EVIL);
    git(root, "add", "-A");

    const runRepo = `${base}/forged-run.git`;
    const evilTree = git(root, "write-tree");
    const forged = `tree ${evilTree}\nauthor t <t@t> 1 +0000\ncommitter t <t@t> 1 +0000\n\nforged\n`;
    const path = `${runRepo}/objects/${start.commit.slice(0, 2)}/${start.commit.slice(2)}`;

    git(base, "init", "-q", "--bare", runRepo);
    writeFileSync(`${runRepo}/objects/info/alternates`, `${root}/.git/objects\n`);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, deflateSync(Buffer.from(`commit ${Buffer.byteLength(forged)}\0${forged}`)));

    assert.deepEqual(listed(root, runRepo, start), ["Signals/.agents"]);
    rmSync(runRepo, { recursive: true, force: true });
  });
});

describe("startCommitOf", () => {
  it("is the commit and the shared object store of a mounted worktree, and null without either", () => {
    const mounted = { repo: "app", path: "/w", runRepo: "/r", objectsDir: "/o", startCommit: "abc" };

    assert.deepEqual(startCommitOf(mounted), { commit: "abc", objectsDir: "/o" });
    assert.equal(startCommitOf({ ...mounted, startCommit: undefined }), null);
    assert.equal(startCommitOf({ ...mounted, objectsDir: undefined }), null);
  });
});
