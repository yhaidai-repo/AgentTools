import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { barNeedsWrap } from "./barNeedsWrap";

describe("barNeedsWrap", () => {
  it("keeps one row while the links fit", () => {
    assert.equal(barNeedsWrap(0), false);
    assert.equal(barNeedsWrap(-10), false);
  });

  it("wraps as soon as the links run past their box", () => {
    assert.equal(barNeedsWrap(1), true);
    assert.equal(barNeedsWrap(60), true);
  });
});
