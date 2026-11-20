import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { holdItemIdOf, holdReason } from "./commitBuild";

describe("holdItemIdOf", () => {
  it("reads the hand-over task out of the reason a worktree is held with", () => {
    assert.equal(holdItemIdOf(holdReason("HT-7-002")), "HT-7-002");
  });

  it("finds no task in a hold that is not PowerLoom's", () => {
    assert.equal(holdItemIdOf("reviewing by hand"), null);
    assert.equal(holdItemIdOf(""), null);
    assert.equal(holdItemIdOf("PowerLoom: HT-7-002 (something else)"), null);
  });
});
