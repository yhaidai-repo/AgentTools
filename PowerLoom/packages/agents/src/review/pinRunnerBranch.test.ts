import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { pullRequest } from "@powerloom/db";
import { pinRunnerBranch } from "./pinRunnerBranch";

type PullRequestRow = typeof pullRequest.$inferSelect;

describe("pinRunnerBranch", () => {
  const pr = { id: 9000004, origin: "runner", sourceRef: "refs/heads/feature/1-x", sourceCommit: "a".repeat(40) } as PullRequestRow;
  const repo = { name: "Orders" } as never;
  const cacheAt = (resolved: { commit: string; note?: string }) => ({ refs: { resolve: async () => resolved } }) as never;

  it("pins a runner review to the commit its branch is at now and warns when it is not the remote's", async () => {
    const pinned = await pinRunnerBranch(cacheAt({ commit: "b".repeat(40), note: "local, diverged from origin" }), repo, pr);

    assert.equal(pinned.pr.sourceCommit, "b".repeat(40));
    assert.match(pinned.note ?? "", /feature\/1-x is read from PowerLoom's own clone of the repo \(local, diverged from origin\)/);
  });

  it("says nothing when the commit is the remote's", async () => {
    assert.equal((await pinRunnerBranch(cacheAt({ commit: "b".repeat(40) }), repo, pr)).note, null);
  });

  it("leaves every other review as it is, without reading any branch", async () => {
    const other = { ...pr, origin: "local-repo" };
    const unread = { refs: { resolve: async () => { throw new Error("read"); } } } as never;

    assert.deepEqual(await pinRunnerBranch(unread, repo, other), { pr: other, note: null });
  });
});
