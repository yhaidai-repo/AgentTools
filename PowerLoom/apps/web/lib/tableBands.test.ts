import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { countText, sectionSize, startsSection } from "./tableBands";

const BANDS = [
  { section: "PowerLoom", rows: [1, 2] },
  { section: "PowerLoom", rows: [3] },
  { section: "Personal", rows: [4] },
];
const sectionOf = (band: { section: string }) => band.section;

describe("a banded table", () => {
  it("names a section only above its first band", () => {
    assert.deepEqual(BANDS.map((_, index) => startsSection(BANDS, index, sectionOf)), [true, false, true]);
  });

  it("counts every row of a section", () => {
    assert.equal(sectionSize(BANDS, "PowerLoom", sectionOf), 3);
  });

  it("says one or many", () => {
    assert.deepEqual([countText(1, "rule"), countText(4, "rule")], ["1 rule", "4 rules"]);
  });
});
