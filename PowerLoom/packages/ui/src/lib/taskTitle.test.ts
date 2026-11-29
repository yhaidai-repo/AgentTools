import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { longTitleProblem } from "./taskTitle";

describe("longTitleProblem", () => {
  it("has nothing to say about a title of up to 120 characters, spaces around it aside", () => {
    assert.equal(longTitleProblem(""), undefined);
    assert.equal(longTitleProblem(` ${"a".repeat(120)} `), undefined);
  });

  it("names the limit and the title's length beyond it", () => {
    assert.equal(longTitleProblem("a".repeat(121)), "A task's title takes at most 120 characters; this one has 121.");
  });
});
