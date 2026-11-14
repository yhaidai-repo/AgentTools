import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { inspectorFor } from "./inspectorFor";
import { WorktreePlanningFolder } from "./WorktreePlanningFolder";

describe("WorktreePlanningFolder.inspect", () => {
  it("asks the inspector for the worktree it was made for", async () => {
    const asked: string[] = [];
    const folder = new WorktreePlanningFolder("/repo-cache/.worktrees/c/app/feature-1", async (worktree) => {
      asked.push(worktree);

      return { phases: 2 };
    });

    assert.deepEqual(await folder.inspect(), { phases: 2 });
    assert.deepEqual(asked, ["/repo-cache/.worktrees/c/app/feature-1"]);
  });
});

describe("inspectorFor", () => {
  it("fails for a run with no sandbox, and does not run the tool in the runner's process", async () => {
    const inspect = inspectorFor({ runSandbox: undefined });

    await assert.rejects(() => inspect("/repo-cache/.worktrees/c/app/feature-1"), /runs in the run's sandbox, and the run has none/);
  });
});
