import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { hasJustFinished } from "./finishedAction";

describe("hasJustFinished", () => {
  it("is true only when a pending action stops being pending", () => {
    assert.equal(hasJustFinished(true, false), true);
    assert.equal(hasJustFinished(false, false), false);
    assert.equal(hasJustFinished(true, true), false);
    assert.equal(hasJustFinished(false, true), false);
  });
});
