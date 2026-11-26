import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CappedText } from "./CappedText";

describe("text kept up to a size", () => {
  it("holds nothing more once it is full, however much follows", () => {
    const capped = new CappedText(10);

    for (let chunk = 0; chunk < 10_000; chunk++) {
      capped.add(Buffer.alloc(1024, "e"));
    }

    assert.equal(capped.text(), "e".repeat(10));
    assert.equal(capped.truncated, true);
    assert.equal(capped["chunks"].length, 1);
  });

  it("is cut only once something didn't fit", () => {
    const capped = new CappedText(4);

    capped.add(Buffer.from("ab"));
    capped.add(Buffer.from("cd"));
    assert.equal(capped.truncated, false);

    capped.add(Buffer.from("e"));
    assert.equal(capped.truncated, true);
    assert.equal(capped.text(), "abcd");
  });
});
