import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BAR_UNWRAP_SLACK, barNeedsWrap } from "./barNeedsWrap";

describe("barNeedsWrap", () => {
  it("keeps one row while the links fit", () => {
    assert.equal(barNeedsWrap(false, 0, 0), false);
    assert.equal(barNeedsWrap(false, -10, 40), false);
  });

  it("wraps as soon as the links run past their box", () => {
    assert.equal(barNeedsWrap(false, 1, 0), true);
    assert.equal(barNeedsWrap(true, 60, 0), true);
  });

  it("stays wrapped until the bar fits with room to spare, so it doesn't flicker at the edge", () => {
    assert.equal(barNeedsWrap(true, 0, BAR_UNWRAP_SLACK - 1), true);
    assert.equal(barNeedsWrap(true, 0, BAR_UNWRAP_SLACK), false);
  });
});
