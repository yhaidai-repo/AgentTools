import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { syncCardsOf } from "./syncCards";

describe("the Sync tab's cards", () => {
  it("shows the mail sync, and nothing of Azure DevOps or pull requests, in a vault with neither integration", () => {
    assert.deepEqual(syncCardsOf({ ado: false, github: false }), ["mailSync"]);
  });

  it("adds the PBI sync and pull requests with Azure DevOps, and no card of its own for the link job", () => {
    assert.deepEqual(syncCardsOf({ ado: true, github: false }), ["pbiSync", "mailSync", "pullRequests"]);
  });

  it("adds only pull requests with GitHub alone", () => {
    assert.deepEqual(syncCardsOf({ ado: false, github: true }), ["mailSync", "pullRequests"]);
  });
});
