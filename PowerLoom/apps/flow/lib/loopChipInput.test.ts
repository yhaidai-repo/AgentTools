import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { chipInputOf, chipKeyRevertsTo } from "./loopChipInput";

describe("chipInputOf", () => {
  it("keeps a whole number from 1 to 20", () => {
    assert.deepEqual(["1", "7", "20"].map(chipInputOf), [{ max: 1, invalid: false }, { max: 7, invalid: false }, { max: 20, invalid: false }]);
  });

  it("marks an empty field, 0, a number over 20 and a fraction as invalid and keeps nothing", () => {
    for (const text of ["", "0", "21", "2.5", "-3"]) {
      assert.deepEqual(chipInputOf(text), { max: null, invalid: true }, text);
    }
  });
});

describe("chipKeyRevertsTo", () => {
  it("gives back the number the edit began with on Escape and nothing on any other key", () => {
    assert.equal(chipKeyRevertsTo("Escape", 4), 4);
    assert.equal(chipKeyRevertsTo("Enter", 4), null);
    assert.equal(chipKeyRevertsTo("1", 4), null);
  });
});
