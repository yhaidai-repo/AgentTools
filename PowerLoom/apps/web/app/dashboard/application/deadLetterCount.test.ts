import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { deadLetterCountText } from "./deadLetterCount";

describe("deadLetterCountText", () => {
  it("names the count with the right plural", () => {
    assert.equal(deadLetterCountText(1), "1 dead letter");
    assert.equal(deadLetterCountText(6576), "6576 dead letters");
    assert.equal(deadLetterCountText(0), "0 dead letters");
  });
});
