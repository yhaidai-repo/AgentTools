import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { RepoCache, RepoRef, RunRepoRecord } from "@agenttools/runtime";
import { settleRunRepos } from "./settleRunRepos";

function recordOf(fields: Partial<RunRepoRecord>): RunRepoRecord {
  return { repo: "shop", runId: "6541", branch: "feature-1", base: "a".repeat(40), worktree: "/c/.worktrees/v/shop/feature-1", runRepo: "/c/.runs/v/shop/6541", objectsDir: "/c/v/shop/.git/objects", checkout: "/c/v/shop", ...fields };
}

function cacheOf(records: RunRepoRecord[], calls: string[]): Pick<RepoCache, "runRepoRecords" | "removeRunRepo" | "pointRunWorktreeBack"> {
  return {
    runRepoRecords: async () => records,
    removeRunRepo: async (_repo: RepoRef, runId: string) => { calls.push(`remove ${runId}`); },
    pointRunWorktreeBack: async (_repo: RepoRef, runId: string) => { calls.push(`point back ${runId}`); },
  };
}

describe("settleRunRepos", () => {
  it("removes the git dir of a run whose branch is in the shared clone", async () => {
    const calls: string[] = [];

    await settleRunRepos(cacheOf([recordOf({ isImported: true })], calls), 6541);

    assert.deepEqual(calls, ["remove 6541"]);
  });

  it("keeps the git dir of a run whose branch was not taken (its hand-over failed) and points the worktree back at the shared clone", async () => {
    const calls: string[] = [];

    await settleRunRepos(cacheOf([recordOf({})], calls), 6541);

    assert.deepEqual(calls, ["point back 6541"]);
  });

  it("touches only the run's own records", async () => {
    const calls: string[] = [];

    await settleRunRepos(cacheOf([recordOf({ runId: "6540" }), recordOf({ runId: "6541", isImported: true }), recordOf({ runId: "6542" })], calls), 6541);

    assert.deepEqual(calls, ["remove 6541"]);
  });
});
