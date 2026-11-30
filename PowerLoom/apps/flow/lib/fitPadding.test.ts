import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fitPadding } from "./fitPadding";

describe("fitPadding", () => {
  it("keeps a share of the canvas on the sides and bottom", () => {
    const padding = fitPadding(0.15, 100);

    assert.equal(padding.left, "15%");
    assert.equal(padding.right, "15%");
    assert.equal(padding.bottom, "15%");
  });

  it("starts the top under the bar, with a little room", () => {
    assert.equal(fitPadding(0.15, 119).top, "135px");
    assert.equal(fitPadding(0.2, 0).top, "16px");
  });
});
