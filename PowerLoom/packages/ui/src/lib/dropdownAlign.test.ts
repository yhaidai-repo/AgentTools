import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fittingAlign, fittingMaxHeight } from "./dropdownAlign";

describe("fittingAlign", () => {
  it("keeps the wanted side while the menu fits there", () => {
    assert.equal(fittingAlign("right", { left: 700, right: 760 }, 240, 800), "right");
    assert.equal(fittingAlign("left", { left: 100, right: 160 }, 240, 800), "left");
  });

  it("opens to the right of a button near the left edge, where a right-aligned menu would leave the screen", () => {
    assert.equal(fittingAlign("right", { left: 20, right: 80 }, 240, 800), "left");
  });

  it("opens to the left of a button near the right edge, where a left-aligned menu would leave the screen", () => {
    assert.equal(fittingAlign("left", { left: 740, right: 790 }, 240, 800), "right");
  });

  it("keeps the wanted side when the menu fits on neither", () => {
    assert.equal(fittingAlign("right", { left: 20, right: 80 }, 900, 800), "right");
  });
});

describe("fittingMaxHeight", () => {
  it("leaves the room under the menu's top, less a gap", () => {
    assert.equal(fittingMaxHeight(200, 600), 388);
  });

  it("never goes under a few rows, however low the menu starts", () => {
    assert.equal(fittingMaxHeight(580, 600), 160);
  });
});
