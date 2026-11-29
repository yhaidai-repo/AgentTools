import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { runCountsNote } from "./runCountsNote";

describe("runCountsNote", () => {
  it("says nothing when every run went well", () => {
    assert.equal(runCountsNote(0, 0), undefined);
  });

  it("names failed and cancelled runs apart", () => {
    assert.equal(runCountsNote(2, 0), "2 failed");
    assert.equal(runCountsNote(0, 1), "1 cancelled");
    assert.equal(runCountsNote(1, 1), "1 failed · 1 cancelled");
  });
});
