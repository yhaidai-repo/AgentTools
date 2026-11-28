import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { categoryColorOf } from "./categoryColors";

const CATEGORIES = ["authoring", "docs", "engineering", "Other"];

describe("a skill category's colour", () => {
  it("gives each category in use its own series slot, in their order", () => {
    assert.deepEqual(CATEGORIES.slice(0, 3).map((category) => categoryColorOf(CATEGORIES, category)), ["var(--series-1)", "var(--series-2)", "var(--series-3)"]);
  });

  it("keeps skills with no category grey", () => {
    assert.equal(categoryColorOf(CATEGORIES, "Other"), "var(--faint)");
  });

  it("starts over after the twelfth slot", () => {
    const many = Array.from({ length: 14 }, (_, index) => `c${String(index).padStart(2, "0")}`);

    assert.equal(categoryColorOf(many, "c12"), "var(--series-1)");
  });
});
