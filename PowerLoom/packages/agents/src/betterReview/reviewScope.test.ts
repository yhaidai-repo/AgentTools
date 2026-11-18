import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PullRequestCheckout, RepoCache, RepoRef } from "@agenttools/runtime";
import { parseUnifiedDiff } from "../review/prDiff";
import { chooseScope } from "./reviewScope";

const repo: RepoRef = { name: "orders", remoteUrl: "", defaultBranch: "main" };
const checkout: PullRequestCheckout = { path: "/x", sourceCommit: "head", targetCommit: "target", mergeBase: "base" };
const prFiles = parseUnifiedDiff("diff --git a/src/A.cs b/src/A.cs\n--- a/src/A.cs\n+++ b/src/A.cs\n@@ -1 +1 @@\n-x\n+y\n");
const deleteOnly = "diff --git a/src/A.cs b/src/A.cs\ndeleted file mode 100644\n--- a/src/A.cs\n+++ /dev/null\n@@ -1 +0,0 @@\n-y\n";

function cacheDiffing(diff: string): RepoCache {
  return { diff: async () => diff } as unknown as RepoCache;
}

describe("chooseScope: has the code changed", () => {
  it("is changed for a full review", async () => {
    assert.equal((await chooseScope(cacheDiffing(""), repo, checkout, prFiles, null, 3000, false)).codeChanged, true);
  });

  it("is changed for a follow-up whose only change since the last review is a deleted file, though nothing is left to review", async () => {
    const choice = await chooseScope(cacheDiffing(deleteOnly), repo, checkout, prFiles, "earlier", 3000, false);

    assert.equal(choice.mode.kind, "follow-up");
    assert.equal(choice.scope.reviewed.length, 0);
    assert.equal(choice.codeChanged, true);
  });

  it("is not changed for a follow-up at the commit the last review saw", async () => {
    const choice = await chooseScope(cacheDiffing(""), repo, checkout, prFiles, "head", 3000, false);

    assert.equal(choice.codeChanged, false);
  });
});
