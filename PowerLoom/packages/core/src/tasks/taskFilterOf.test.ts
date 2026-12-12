import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isPbiId, taskFilterOf } from "./taskFilterOf";

describe("taskFilterOf", () => {
  it("reads the search text trimmed and empty when there is none", () => {
    assert.equal(taskFilterOf({ q: "  Q-39657-018 " }).q, "Q-39657-018");
    assert.equal(taskFilterOf({}).q, "");
  });
});

describe("isPbiId", () => {
  it("takes a PBI's number and refuses any other text", () => {
    assert.equal(isPbiId("39657"), true);
    assert.equal(isPbiId("Q-39657-018"), false);
    assert.equal(isPbiId("none"), false);
  });
});
