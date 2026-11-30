import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { dropdownMenuClass, fittingAlign, fittingVertical } from "./dropdownAlign";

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

describe("fittingVertical", () => {
  it("opens under the button, as tall as the room, when the whole menu fits there", () => {
    assert.deepEqual(fittingVertical({ top: 100, bottom: 124 }, 300, 600), { up: false, maxHeight: 454 });
  });

  it("opens above the button when the menu does not fit under it and there is more room above", () => {
    assert.deepEqual(fittingVertical({ top: 400, bottom: 424 }, 371, 600), { up: true, maxHeight: 378 });
  });

  it("stays under the button, scrolling inside itself, when under has the most room", () => {
    assert.deepEqual(fittingVertical({ top: 40, bottom: 64 }, 900, 600), { up: false, maxHeight: 514 });
  });

  it("never gets shorter than a few rows", () => {
    assert.equal(fittingVertical({ top: 560, bottom: 584 }, 900, 600).maxHeight, 538);
    assert.equal(fittingVertical({ top: 40, bottom: 590 }, 900, 600).maxHeight, 120);
  });
});

describe("dropdownMenuClass", () => {
  it("keeps the canvas's wheel, pan and drag off a menu that scrolls inside itself", () => {
    assert.equal(dropdownMenuClass("left", true, false), "dropdown-menu align-left nowheel nopan nodrag");
  });

  it("leaves a plain menu alone and marks one that opens upward", () => {
    assert.equal(dropdownMenuClass("right", false, true), "dropdown-menu align-right opens-up");
  });
});

describe("a menu kept clear of the window's edges and the top bar", () => {
  it("moves to the other side when the wanted one would end within the edge gap", () => {
    assert.equal(fittingAlign("left", { left: 560, right: 600 }, 235, 800, 12), "right");
    assert.equal(fittingAlign("left", { left: 560, right: 600 }, 235, 800), "left");
  });

  it("opens up only as high as the bar's bottom", () => {
    const fit = fittingVertical({ top: 150, bottom: 180 }, 900, 400, 100);

    assert.equal(fit.up, false);
    assert.equal(fittingVertical({ top: 300, bottom: 330 }, 900, 340, 100).maxHeight, 178);
  });

  it("compares the sizes on screen when the page zooms the menu", () => {
    assert.equal(fittingVertical({ top: 40, bottom: 60 }, 300, 400, 0, 0.5).up, false);
    assert.equal(fittingVertical({ top: 40, bottom: 60 }, 300, 400, 0, 1).up, false);
    assert.equal(fittingVertical({ top: 40, bottom: 60 }, 300, 400, 0, 2).maxHeight, 159);
  });
});
