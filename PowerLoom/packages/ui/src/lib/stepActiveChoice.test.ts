import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { stepActiveChoice } from "./stepActiveChoice";

describe("stepActiveChoice", () => {
  it("moves down from none to the first and wraps after the last", () => {
    assert.equal(stepActiveChoice("ArrowDown", -1, 3), 0);
    assert.equal(stepActiveChoice("ArrowDown", 2, 3), 0);
  });

  it("moves up from none or the first to the last", () => {
    assert.equal(stepActiveChoice("ArrowUp", -1, 3), 2);
    assert.equal(stepActiveChoice("ArrowUp", 0, 3), 2);
    assert.equal(stepActiveChoice("ArrowUp", 2, 3), 1);
  });

  it("has none in an empty list and keeps the choice for other keys", () => {
    assert.equal(stepActiveChoice("ArrowDown", -1, 0), -1);
    assert.equal(stepActiveChoice("a", 1, 3), 1);
  });
});
