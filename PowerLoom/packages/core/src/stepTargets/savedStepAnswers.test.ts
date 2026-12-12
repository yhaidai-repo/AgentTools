import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { doneInPowerLoom, isEveryStepSaved, withSavedLines } from "./savedStepAnswers";

describe("doneInPowerLoom", () => {
  it("reports what the save said", () => {
    assert.equal(doneInPowerLoom("Saved 3 repo(s)."), "Done in PowerLoom: Saved 3 repo(s).");
  });
});

describe("isEveryStepSaved", () => {
  it("is true once every step has a saved answer", () => {
    assert.equal(isEveryStepSaved(2, { 0: "a", 1: "b" }), true);
  });

  it("is false while a step has none", () => {
    assert.equal(isEveryStepSaved(2, { 1: "b" }), false);
  });

  it("is false for a task without steps", () => {
    assert.equal(isEveryStepSaved(0, {}), false);
  });
});

describe("withSavedLines", () => {
  it("adds one line per step after what the person wrote", () => {
    assert.equal(withSavedLines("Checked.", { 0: "Done in PowerLoom: A", 1: "Done in PowerLoom: B" }), "Checked.\nStep 1: Done in PowerLoom: A\nStep 2: Done in PowerLoom: B");
  });

  it("adds a line only once", () => {
    const once = withSavedLines("", { 0: "Done in PowerLoom: A" });

    assert.equal(withSavedLines(once, { 0: "Done in PowerLoom: A" }), "Step 1: Done in PowerLoom: A");
  });
});
