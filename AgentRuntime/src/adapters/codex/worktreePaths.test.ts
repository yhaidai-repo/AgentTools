import assert from "node:assert/strict";
import { test } from "node:test";
import { worktreeTarget } from "./worktreePaths";

const ROOT = "/repo-cache/.worktrees/cache/repo/branch";

test("a relative path is taken from the worktree and shown to the policies relative to it", () => {
  assert.deepEqual(worktreeTarget(ROOT, "src/a.ts"), { absolute: `${ROOT}/src/a.ts`, forPolicy: "src/a.ts" });
  assert.deepEqual(worktreeTarget(ROOT, "./src//a.ts"), { absolute: `${ROOT}/src/a.ts`, forPolicy: "src/a.ts" });
  assert.deepEqual(worktreeTarget(ROOT, "."), { absolute: ROOT, forPolicy: "." });
});

test("what climbs and comes back is the file it reaches, so a policy cannot be told another name", () => {
  assert.equal(worktreeTarget(ROOT, ".planning/../src/x.ts").forPolicy, "src/x.ts");
  assert.equal(worktreeTarget(ROOT, ".planning//config.json").forPolicy, ".planning/config.json");
});

test("an absolute path inside the worktree is relative for the policies; one outside stays absolute", () => {
  assert.equal(worktreeTarget(ROOT, `${ROOT}/a.txt`).forPolicy, "a.txt");
  assert.deepEqual(worktreeTarget(ROOT, "../x.txt"), { absolute: "/repo-cache/.worktrees/cache/repo/x.txt", forPolicy: "/repo-cache/.worktrees/cache/repo/x.txt" });
  assert.equal(worktreeTarget(ROOT, "/etc/passwd").forPolicy, "/etc/passwd");
});

test("a sibling folder that starts with the worktree's name is outside it", () => {
  assert.equal(worktreeTarget(ROOT, `${ROOT}-other/x`).forPolicy, `${ROOT}-other/x`);
});

test("GSD's home form names the worktree's read-only copy of the install, and only that folder", () => {
  for (const form of ["$HOME", "${HOME}", "~"]) {
    assert.equal(worktreeTarget(ROOT, `${form}/.codex/gsd-core/bin/gsd-tools.cjs`).absolute, `${ROOT}/.codex/gsd-core/bin/gsd-tools.cjs`);
  }

  assert.equal(worktreeTarget(ROOT, "$HOME/.codex/auth.json").absolute, `${ROOT}/$HOME/.codex/auth.json`);
  assert.equal(worktreeTarget(ROOT, "$HOME/.codex/gsd-core-evil/x").absolute, `${ROOT}/$HOME/.codex/gsd-core-evil/x`);
});
