import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { workspacePath } from "./workspacePath";

const WORKTREE = "/repo-cache/.worktrees/team/app/feature-1";

describe("workspacePath", () => {
  it("keeps a path in the workspace and puts a relative one below it", () => {
    assert.deepEqual(workspacePath("repo/src/a.ts"), { ok: true, value: "/workspace/repo/src/a.ts" });
    assert.deepEqual(workspacePath("/workspace"), { ok: true, value: "/workspace" });
    assert.equal(workspacePath("/workspace/../etc").ok, false);
    assert.equal(workspacePath("/repo-cache/x").ok, false);
  });

  it("also allows the run's worktree when the sandbox has one, and still nothing else", () => {
    const roots = ["/workspace", WORKTREE];

    assert.deepEqual(workspacePath(`${WORKTREE}/src/a.ts`, roots), { ok: true, value: `${WORKTREE}/src/a.ts` });
    assert.deepEqual(workspacePath(WORKTREE, roots), { ok: true, value: WORKTREE });
    assert.deepEqual(workspacePath("repo/a.ts", roots), { ok: true, value: "/workspace/repo/a.ts" });
    assert.equal(workspacePath(`${WORKTREE}/../other/branch`, roots).ok, false);
    assert.equal(workspacePath("/repo-cache/team/app/.git/config", roots).ok, false);
    assert.equal(workspacePath(`${WORKTREE}-evil/x`, roots).ok, false);
  });
});
