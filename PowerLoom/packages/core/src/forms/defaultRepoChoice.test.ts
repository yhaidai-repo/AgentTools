import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { defaultRepoChoice } from "./defaultRepoChoice";

describe("defaultRepoChoice", () => {
  it("chooses the only enabled repository", () => {
    assert.deepEqual(defaultRepoChoice(["pvs"]), ["pvs"]);
  });

  it("chooses none when there are several, or none, to pick from", () => {
    assert.deepEqual(defaultRepoChoice(["pvs", "vapi"]), []);
    assert.deepEqual(defaultRepoChoice([]), []);
  });

  it("returns a copy the form may change", () => {
    const enabled = ["pvs"];

    assert.notEqual(defaultRepoChoice(enabled), enabled);
  });
});
