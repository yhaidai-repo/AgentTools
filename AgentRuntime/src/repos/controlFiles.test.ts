import assert from "node:assert/strict";
import { accessSync, constants, existsSync, mkdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { afterEach, describe, it } from "node:test";
import { ShellTestScratch } from "../testSupport/shellTestScratch";
import { lockControlFiles, lockRepoControlFiles, unlockControlFiles, unlockRepoControlFiles } from "./controlFiles";
import { removeFolder } from "./removeFolder";

// A folder's read-only mode keeps entries out on POSIX only, and no mode stops the root user.
const isRoot = process.getuid?.() === 0;
const cannotLockFolders = process.platform === "win32" || isRoot;
const scratches: ShellTestScratch[] = [];

function preparedWorktree(): { scratch: ShellTestScratch; cache: string; worktree: string } {
  const scratch = new ShellTestScratch();
  const { cache, worktree } = scratch.worktree();

  scratches.push(scratch);

  for (const file of [".claude/settings.json", ".claude/settings.local.json", ".claude/hooks/gsd-hook.js", ".claude/gsd-core/bin/gsd-tools.cjs", ".codex/config.toml", ".claude/.gitignore", ".claude/commands/gsd-plan.md", ".planning/config.json", "src/app.ts"]) {
    scratch.file(`${worktree}/${file}`, "original\n");
  }

  return { scratch, cache, worktree };
}

function isWritable(path: string): boolean {
  try {
    accessSync(path, constants.W_OK);

    return !isRoot || true;
  } catch {
    return false;
  }
}

function canAddEntryTo(folder: string): boolean {
  try {
    writeFileSync(`${folder}/added.txt`, "x");

    return true;
  } catch {
    return false;
  }
}

afterEach(() => {
  scratches.splice(0).forEach((scratch) => scratch.dispose());
});

describe("control files", { skip: isRoot ? "the root user is not stopped by file modes" : false }, () => {
  it("makes the settings, hooks, GSD tool, Codex folder and git pointer of the worktree, and the cached repo's hooks and config, read-only", async () => {
    const { cache, worktree } = preparedWorktree();

    await lockControlFiles(worktree);
    await lockRepoControlFiles(cache);

    for (const file of [".claude/settings.json", ".claude/settings.local.json", ".claude/hooks/gsd-hook.js", ".claude/gsd-core/bin/gsd-tools.cjs", ".codex/config.toml", ".git"]) {
      assert.equal(isWritable(`${worktree}/${file}`), false, file);
    }

    assert.equal(isWritable(`${cache}/.git/config`), false);
    assert.equal(isWritable(`${cache}/.git/hooks/pre-commit.sample`), false);
  });

  it("leaves the worktree's own files, GSD's planning folder and the other Claude folder entries writable", async () => {
    const { worktree } = preparedWorktree();

    await lockControlFiles(worktree);

    for (const file of [".planning/config.json", "src/app.ts", ".claude/.gitignore", ".claude/commands/gsd-plan.md"]) {
      assert.equal(isWritable(`${worktree}/${file}`), true, file);
    }

    assert.equal(canAddEntryTo(`${worktree}/.planning`), true);
    assert.equal(canAddEntryTo(`${worktree}/.claude`), true);
  });

  it("keeps new files out of the hooks and tool folders", { skip: cannotLockFolders }, async () => {
    const { cache, worktree } = preparedWorktree();

    await lockControlFiles(worktree);
    await lockRepoControlFiles(cache);

    for (const folder of [`${worktree}/.claude/hooks`, `${worktree}/.claude/gsd-core/bin`, `${worktree}/.codex`, `${cache}/.git/hooks`]) {
      assert.equal(canAddEntryTo(folder), false, folder);
    }
  });

  it("gives the owner write access to the worktree's files back, and does so again without harm", async () => {
    const { worktree } = preparedWorktree();

    await lockControlFiles(worktree);
    await unlockControlFiles(worktree);
    await unlockControlFiles(worktree);

    assert.equal(isWritable(`${worktree}/.claude/settings.json`), true);
    assert.equal(isWritable(`${worktree}/.git`), true);
    assert.equal(canAddEntryTo(`${worktree}/.claude/hooks`), true);
  });

  it("leaves the repo's hooks and config locked when a worktree is unlocked, as another run may be using the repo", async () => {
    const { cache, worktree } = preparedWorktree();

    await lockControlFiles(worktree);
    await lockRepoControlFiles(cache);
    await unlockControlFiles(worktree);

    assert.equal(isWritable(`${cache}/.git/config`), false);
    assert.equal(isWritable(`${cache}/.git/hooks/pre-commit.sample`), false);
  });

  it("gives the repo's hooks and config back only when a cached clone is to be removed", async () => {
    const { cache, worktree } = preparedWorktree();

    await lockControlFiles(worktree);
    await lockRepoControlFiles(cache);
    await unlockRepoControlFiles(cache);

    assert.equal(isWritable(`${cache}/.git/config`), true);
    assert.equal(canAddEntryTo(`${cache}/.git/hooks`), true);
  });

  it("locks and unlocks a worktree that has none of them", async () => {
    const scratch = new ShellTestScratch();
    const empty = scratch.folder("empty");

    scratches.push(scratch);

    await lockControlFiles(empty);
    await unlockControlFiles(`${empty}/does-not-exist`);

    assert.equal(statSync(empty).isDirectory(), true);
  });

  it("does not follow a link out of the worktree", { skip: process.platform === "win32" }, async () => {
    const { scratch, worktree } = preparedWorktree();
    const outside = scratch.file(`${scratch.root}/outside.txt`, "outside\n");

    symlinkSync(outside, `${worktree}/.claude/hooks/link.txt`);

    await lockControlFiles(worktree);

    assert.equal(isWritable(outside), true);
  });

  it("lets the runner remove a locked worktree", async () => {
    const { worktree } = preparedWorktree();

    await lockControlFiles(worktree);
    await removeFolder(worktree);

    assert.equal(existsSync(worktree), false);
  });

  it("lets the runner write the files again after unlocking, as a GSD install does", async () => {
    const { worktree } = preparedWorktree();

    await lockControlFiles(worktree);
    await unlockControlFiles(worktree);
    writeFileSync(`${worktree}/.claude/settings.local.json`, "installed\n");
    mkdirSync(`${worktree}/.claude/hooks/more`, { recursive: true });

    assert.equal(readFileSync(`${worktree}/.claude/settings.local.json`, "utf8"), "installed\n");
  });
});
