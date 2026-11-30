import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { deadLetterPointer } from "./deadLetterPointer";

describe("deadLetterPointer", () => {
  it("names the card below with the count", () => {
    assert.equal(deadLetterPointer(6566), "6566 dead letters below");
    assert.equal(deadLetterPointer(1), "1 dead letter below");
  });

  it("does not send the reader to the page they are already on", () => {
    assert.doesNotMatch(deadLetterPointer(5), /Dashboard|Application/);
  });
});
