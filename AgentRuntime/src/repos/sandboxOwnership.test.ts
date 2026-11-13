import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { lstatSync, mkdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { runRepoScenario, type RunRepoScenario } from "../testSupport/runRepoScenario";
import { SANDBOX_GID, SANDBOX_UID, brokenControlPaths, ensureControlFolders, prepareSandboxOwnership, removeBrokenControlFolders } from "./sandboxOwnership";

// The ownership the sandbox needs (design docs/design/sandbox-shell.md §2.1, §8), proved with real git and real users: the sandbox user owns the worktree,
// the control paths stay root's. Linux and root only (it changes owners); the Docker run of the powerloom-app image does it.
const isRoot = process.platform === "linux" && process.getuid?.() === 0;
const scenes: RunRepoScenario[] = [];

async function scene(): Promise<RunRepoScenario> {
  const made = await runRepoScenario();

  scenes.push(made);

  return made;
}

afterEach(() => {
  scenes.splice(0).forEach((made) => rmSync(made.root, { recursive: true, force: true }));
});

describe("prepareSandboxOwnership", { skip: isRoot ? false : "it changes owners: Linux and root only" }, () => {
  it("gives the sandbox user the worktree's files and keeps the control paths root's, so the pointer file and the settings cannot be replaced", async () => {
    const { worktree, sandbox } = await scene();

    for (const path of [join(worktree, "a.txt"), worktree]) {
      assert.equal(statSync(path).uid, SANDBOX_UID, path);
    }

    for (const path of [join(worktree, ".claude"), join(worktree, ".codex"), join(worktree, ".git"), join(worktree, ".claude", ".gitignore")]) {
      assert.equal(lstatSync(path).uid, 0, path);
    }

    assert.notEqual(sandbox("echo x > .git").status, 0);
    assert.notEqual(sandbox("echo x >> .claude/.gitignore").status, 0);
    assert.equal(readFileSync(join(worktree, ".claude", ".gitignore"), "utf8"), "*\n");
  });

  it("does not touch the control paths at all when it hands the worktree over: a file in .claude with an owner of its own keeps it, with the same change time", async () => {
    const { worktree } = await scene();
    const marker = join(worktree, ".claude", "marker");

    writeFileSync(marker, "m");
    execFileSync("chown", ["1234:1234", marker]);

    const before = lstatSync(marker);

    await prepareSandboxOwnership(worktree);

    const after = lstatSync(marker);

    assert.deepEqual([after.uid, after.ctimeMs], [1234, before.ctimeMs]);
    assert.equal(lstatSync(join(worktree, ".claude")).uid, 0);
  });

  it("changes a link in the worktree, never what the link points at", async () => {
    const { root, worktree } = await scene();
    const victim = join(root, "victim.txt");

    writeFileSync(victim, "root's\n");
    symlinkSync(victim, join(worktree, "link-to-victim"));
    await prepareSandboxOwnership(worktree);

    assert.equal(statSync(victim).uid, 0);
    assert.equal(lstatSync(join(worktree, "link-to-victim")).uid, SANDBOX_UID);
  });
});

describe("the control paths between runs", { skip: isRoot ? false : "it needs root to tell a root's folder from an agent's" }, () => {
  it("finds a linked or foreign .claude and a replaced .git pointer, and the preparer's folder makes them again", async () => {
    const { root, worktree } = await scene();
    const elsewhere = join(root, "agent-folder");

    assert.deepEqual(await brokenControlPaths(worktree), []);

    rmSync(join(worktree, ".claude"), { recursive: true, force: true });
    mkdirSync(elsewhere);
    symlinkSync(elsewhere, join(worktree, ".claude"), "dir");
    rmSync(join(worktree, ".codex"), { recursive: true, force: true });
    mkdirSync(join(worktree, ".codex"));
    execFileSync("chown", [`${SANDBOX_UID}:${SANDBOX_GID}`, join(worktree, ".codex")]);

    const broken = await brokenControlPaths(worktree);

    assert.deepEqual(broken.sort(), [".claude", ".codex"]);

    await removeBrokenControlFolders(worktree, broken);
    await ensureControlFolders(worktree);

    assert.deepEqual(await brokenControlPaths(worktree), []);
    assert.equal(lstatSync(join(worktree, ".claude")).isSymbolicLink(), false);
    assert.equal(readFileSync(join(worktree, ".claude", ".gitignore"), "utf8"), "*\n");
  });

  it("calls a .git pointer owned by the sandbox user broken, so the worktree is made again", async () => {
    const { worktree } = await scene();

    execFileSync("chown", [`${SANDBOX_UID}:${SANDBOX_GID}`, join(worktree, ".git")]);

    assert.deepEqual(await brokenControlPaths(worktree), [".git"]);
  });
});
