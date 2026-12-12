import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import type { ToolPolicyCall } from "../../models/ToolPolicyCall";
import { realPathGuard } from "./realPathGuard";
import { cliSpawner } from "./spawnCli";

const roots: string[] = [];

// A worktree, and beside it a file the file tools must not reach through the worktree.
function scratch(): { worktree: string; secret: string; outsideFolder: string } {
  const root = mkdtempSync(join(tmpdir(), "real-path-"));
  const worktree = join(root, "worktree");
  const outsideFolder = join(root, "outside");

  roots.push(root);
  mkdirSync(join(worktree, "src"), { recursive: true });
  mkdirSync(outsideFolder);
  writeFileSync(join(worktree, "src", "a.ts"), "export {};\n");
  writeFileSync(join(outsideFolder, "secret.txt"), "SECRET\n");

  return { worktree, secret: join(outsideFolder, "secret.txt"), outsideFolder };
}

function canLink(): boolean {
  const { worktree, secret } = scratch();

  try {
    symlinkSync(secret, join(worktree, "probe"));

    return true;
  } catch {
    return false;
  }
}

const linkable = canLink();
const call = (name: string, input: Record<string, unknown>): ToolPolicyCall => ({ callId: "c1", name, input, taskId: null, agentType: null });

afterEach(() => {
  roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true }));
});

describe("realPathGuard", () => {
  it("lets the file tools work on files in the folder, relative or absolute, existing or new", async () => {
    const { worktree } = scratch();
    const guard = realPathGuard(worktree);

    for (const [name, input] of [["Read", { file_path: "src/a.ts" }], ["Edit", { file_path: join(worktree, "src", "a.ts") }], ["Write", { file_path: "src/new/deeper/b.ts" }], ["Grep", { path: "src", pattern: "x" }], ["Glob", { pattern: "**/*.ts" }]] as const) {
      assert.deepEqual(await guard(call(name, input)), { allow: true }, name);
    }
  });

  it("leaves a path that looks outside the folder, and every other tool, to the other guards", async () => {
    const { worktree, secret } = scratch();
    const guard = realPathGuard(worktree);

    assert.deepEqual(await guard(call("Read", { file_path: secret })), { allow: true });
    assert.deepEqual(await guard(call("Bash", { command: "cat /proc/1/environ" })), { allow: true });
    assert.deepEqual(await guard(call("Read", {})), { allow: true });
  });

  it("denies a file that is a link out of the folder, for a read, an edit and a write", { skip: !linkable }, async () => {
    const { worktree, secret } = scratch();

    symlinkSync(secret, join(worktree, "environ"));

    const guard = realPathGuard(worktree);

    for (const name of ["Read", "Edit", "Write"]) {
      const decision = await guard(call(name, { file_path: "environ" }));

      assert.equal(decision.allow, false, name);
      assert.match(decision.allow ? "" : decision.reason, /leads out of the run's folder through a symbolic link/);
    }
  });

  it("denies a path through a linked folder, a new file in it, and a link whose target does not exist yet", { skip: !linkable }, async () => {
    const { worktree, outsideFolder } = scratch();

    symlinkSync(outsideFolder, join(worktree, "linked"), "dir");
    symlinkSync(join(outsideFolder, "not-yet.txt"), join(worktree, "dangling"));

    const guard = realPathGuard(worktree);

    assert.equal((await guard(call("Read", { file_path: "linked/secret.txt" }))).allow, false);
    assert.equal((await guard(call("Write", { file_path: "linked/new.txt" }))).allow, false);
    assert.equal((await guard(call("Write", { file_path: "dangling" }))).allow, false);
    assert.equal((await guard(call("Grep", { path: "linked", pattern: "S" }))).allow, false);
  });

  it("reads a relative path against the shell's current folder, as the CLI does: after cd sub, Read link reaches sub/link", { skip: !linkable }, async () => {
    const { worktree, secret } = scratch();

    mkdirSync(join(worktree, "sub"));
    symlinkSync(secret, join(worktree, "sub", "link"));

    const guard = realPathGuard(worktree);
    const inSub = { ...call("Read", { file_path: "link" }), cwd: join(worktree, "sub") };

    assert.equal((await guard(inSub)).allow, false);
    assert.equal((await guard({ ...inSub, name: "Grep", input: { path: "link" } })).allow, false);
    assert.equal((await guard({ ...inSub, cwd: undefined })).allow, true);
    assert.equal((await guard({ ...inSub, input: { file_path: "../src/a.ts" } })).allow, true);
  });

  it("denies a relative path when the shell's current folder is outside the run's folder, and leaves an absolute one to the other guards", async () => {
    const { worktree, secret } = scratch();
    const outsideFolder = join(secret, "..");
    const guard = realPathGuard(worktree);

    assert.equal((await guard({ ...call("Read", { file_path: "secret.txt" }), cwd: outsideFolder })).allow, false);
    assert.equal((await guard({ ...call("Read", { file_path: secret }), cwd: outsideFolder })).allow, true);
  });

  it("denies a link named like '..x' that leads out of the folder, and lets a real folder of that name through", { skip: !linkable }, async () => {
    const { worktree, secret } = scratch();

    symlinkSync(secret, join(worktree, "..x"));
    mkdirSync(join(worktree, "..y"));
    writeFileSync(join(worktree, "..y", "b.ts"), "export {};\n");

    const guard = realPathGuard(worktree);

    assert.equal((await guard(call("Read", { file_path: "..x" }))).allow, false);
    assert.deepEqual(await guard(call("Read", { file_path: "..y/b.ts" })), { allow: true });
  });

  it("denies a loop of links, and lets a link that stays inside the folder through", { skip: !linkable }, async () => {
    const { worktree } = scratch();

    symlinkSync(join(worktree, "loop-b"), join(worktree, "loop-a"));
    symlinkSync(join(worktree, "loop-a"), join(worktree, "loop-b"));
    symlinkSync(join(worktree, "src"), join(worktree, "alias"), "dir");

    const guard = realPathGuard(worktree);

    assert.equal((await guard(call("Read", { file_path: "loop-a" }))).allow, false);
    assert.deepEqual(await guard(call("Read", { file_path: "alias/a.ts" })), { allow: true });
  });
});

describe("the Claude CLI's process", () => {
  it("is started as the sandbox's user only where the runner is root on Linux", () => {
    const isRootOnLinux = process.platform === "linux" && process.getuid?.() === 0;

    assert.equal(cliSpawner() !== null, isRootOnLinux);
  });
});
