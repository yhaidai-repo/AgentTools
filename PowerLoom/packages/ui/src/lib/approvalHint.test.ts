import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { approvalHint } from "./approvalHint";

describe("approvalHint", () => {
  it("speaks of the plan only for a planning task", () => {
    assert.match(approvalHint("planning"), /approves the plan before implementation/);
  });

  it("speaks of the result for the other types, research and custom ones included", () => {
    for (const type of ["research", "refinement", "implement", "test", "docs", "my-agent"]) {
      assert.doesNotMatch(approvalHint(type), /plan/, type);
      assert.match(approvalHint(type), /reviews the result/, type);
    }
  });
});
