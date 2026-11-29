import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isAlreadyCancelled } from "./alreadyCancelled";

describe("a Cancel that finds the execution cancelled", () => {
  it("counts as done", () => {
    assert.equal(isAlreadyCancelled("Execution FX-208 is already cancelled."), true);
  });

  it("is told apart from the other refusals by the word cancelled", () => {
    assert.equal(isAlreadyCancelled("Execution FX-208 is already done."), false);
    assert.equal(isAlreadyCancelled("Execution FX-208 is already failed."), false);
    assert.equal(isAlreadyCancelled("Execution FX-208 doesn't exist."), false);
  });
});
