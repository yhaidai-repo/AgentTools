import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { syncCardsOf } from "./syncCards";

describe("the Sync tab's cards", () => {
  it("shows the mail sync, and nothing of Azure DevOps or pull requests, in a vault with neither integration", () => {
    assert.deepEqual(syncCardsOf({ ado: false, github: false }), ["mailSync"]);
  });

  it("adds the PBI sync, the link job and pull requests with Azure DevOps, in the old order", () => {
    assert.deepEqual(syncCardsOf({ ado: true, github: false }), ["pbiSync", "mailSync", "linkJob", "pullRequests"]);
  });

  it("adds only pull requests with GitHub alone", () => {
    assert.deepEqual(syncCardsOf({ ado: false, github: true }), ["mailSync", "pullRequests"]);
  });
});
