import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { pullRequest } from "@powerloom/db";
import { movedLocalRepoHead } from "./localRepoHead";

type PullRequestRow = typeof pullRequest.$inferSelect;

describe("movedLocalRepoHead", () => {
  const pr = { id: 9000001, origin: "local-repo", sourceCommit: "a".repeat(40) } as PullRequestRow;

  it("moves a local review's head to the commit the run reviewed", () => {
    const moved = movedLocalRepoHead(pr, "b".repeat(40));

    assert.equal(moved.pr.sourceCommit, "b".repeat(40));
    assert.equal(moved.moveTo, "b".repeat(40));
  });

  it("moves a runner review's head the same way", () => {
    const moved = movedLocalRepoHead({ ...pr, origin: "runner" }, "c".repeat(40));

    assert.deepEqual([moved.pr.sourceCommit, moved.moveTo], ["c".repeat(40), "c".repeat(40)]);
    assert.equal(movedLocalRepoHead({ ...pr, origin: "runner" }, pr.sourceCommit).moveTo, null);
  });

  it("leaves a pull request, a GitHub review and an unchanged head alone", () => {
    assert.equal(movedLocalRepoHead({ ...pr, origin: "github" }, "b".repeat(40)).moveTo, null);
    assert.equal(movedLocalRepoHead({ ...pr, origin: "sync" }, "b".repeat(40)).moveTo, null);
    assert.equal(movedLocalRepoHead(pr, pr.sourceCommit).moveTo, null);
  });
});
