import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { WorktreeFsError } from "./WorktreeFsError";
import { ensureWorktreeFolder, isPlainEntry, readWorktreeText, writeWorktreeText } from "./worktreeFs";

const roots: string[] = [];

// A worktree and, beside it, a file the runner must never read or write through the worktree.
function scratch(): { worktree: string; victim: string } {
  const root = mkdtempSync(join(tmpdir(), "worktree-fs-"));
  const worktree = join(root, "worktree");
  const victim = join(root, "victim.txt");

  roots.push(root);
  mkdirSync(join(worktree, ".planning"), { recursive: true });
  writeFileSync(victim, "SECRET\n");

  return { worktree, victim };
}

// A link needs a privilege on Windows; the tests that need one are skipped where it is missing.
function canLink(): boolean {
  const { worktree, victim } = scratch();

  try {
    symlinkSync(victim, join(worktree, "probe"));

    return true;
  } catch {
    return false;
  }
}

const linkable = canLink();

afterEach(() => {
  roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true }));
});

describe("worktreeFs", () => {
  it("reads and writes plain files, makes the folders above a new one, and reads a missing file as null", async () => {
    const { worktree } = scratch();

    await writeWorktreeText(worktree, ".planning/phases/01/PLAN.md", "# plan\n");
    await writeWorktreeText(worktree, ".planning/phases/01/PLAN.md", "# plan 2\n");

    assert.equal(await readWorktreeText(worktree, ".planning/phases/01/PLAN.md"), "# plan 2\n");
    assert.equal(await readWorktreeText(worktree, ".planning/nothing.md"), null);
    assert.equal(await readWorktreeText(worktree, ".planning/nothing/deeper.md"), null);
    assert.equal(await isPlainEntry(worktree, ".planning/phases", "folder"), true);
    assert.equal(await isPlainEntry(worktree, ".planning/phases/01/PLAN.md", "file"), true);
    assert.equal(await isPlainEntry(worktree, ".planning/phases/01/PLAN.md", "folder"), false);
  });

  it("refuses a path that leaves the worktree", async () => {
    const { worktree } = scratch();

    await assert.rejects(readWorktreeText(worktree, "../victim.txt"), WorktreeFsError);
    await assert.rejects(writeWorktreeText(worktree, ".planning/../../victim.txt", "x"), WorktreeFsError);
    await assert.rejects(ensureWorktreeFolder(worktree, "/etc"), WorktreeFsError);
  });

  it("refuses a file that is a folder", async () => {
    const { worktree } = scratch();

    await assert.rejects(readWorktreeText(worktree, ".planning"), /not a plain file/);
    await assert.rejects(writeWorktreeText(worktree, ".planning", "x"), /not a plain file/);
  });

  it("refuses to read a link to a secret and to write through a link, and leaves what it points at as it was", { skip: !linkable }, async () => {
    const { worktree, victim } = scratch();

    symlinkSync(victim, join(worktree, ".planning", "STATE.md"));
    symlinkSync(victim, join(worktree, ".planning", "config.json"));

    await assert.rejects(readWorktreeText(worktree, ".planning/STATE.md"), /symbolic link/);
    await assert.rejects(writeWorktreeText(worktree, ".planning/config.json", "{\"commit_docs\":false}"), /symbolic link/);
    assert.equal(readFileSync(victim, "utf8"), "SECRET\n");
  });

  it("refuses a path through a linked folder, for a read, a write and a new folder", { skip: !linkable }, async () => {
    const { worktree, victim } = scratch();
    const outside = join(victim, "..", "outside");

    mkdirSync(outside);
    writeFileSync(join(outside, "PLAN.md"), "SECRET PLAN\n");
    symlinkSync(outside, join(worktree, ".planning", "phases"), "dir");

    await assert.rejects(readWorktreeText(worktree, ".planning/phases/PLAN.md"), /symbolic link/);
    await assert.rejects(writeWorktreeText(worktree, ".planning/phases/new.md", "x"), /symbolic link/);
    await assert.rejects(ensureWorktreeFolder(worktree, ".planning/phases/sub"), /symbolic link/);
    assert.equal(readFileSync(join(outside, "PLAN.md"), "utf8"), "SECRET PLAN\n");
    assert.equal(await isPlainEntry(worktree, ".planning/phases", "folder"), false);
  });

  it("refuses a link to a folder that is the last part too", { skip: !linkable }, async () => {
    const { worktree, victim } = scratch();

    symlinkSync(join(victim, ".."), join(worktree, ".claude"), "dir");

    await assert.rejects(ensureWorktreeFolder(worktree, ".claude"), /symbolic link/);
  });
});
