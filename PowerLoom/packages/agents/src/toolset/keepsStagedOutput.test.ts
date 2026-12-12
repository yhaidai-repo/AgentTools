import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BetterReviewWriter } from "../betterReview/BetterReviewWriter";
import { AgentToolset } from "./AgentToolset";
import type { RunWriter } from "./models/RunWriter";

function toolsetOf(writers: Partial<RunWriter>[]): AgentToolset {
  return Object.assign(Object.create(AgentToolset.prototype), { writers }) as AgentToolset;
}

describe("a toolset with writers that keep their staged output", () => {
  it("keeps it for Better Review only", () => {
    const review = new BetterReviewWriter({} as never);

    assert.equal(review.keepsStagedOnCheckpoint, true);
    assert.equal(toolsetOf([review]).keepsStagedOutput(), true);
    assert.equal(toolsetOf([{ integration: "research" }, review]).keepsStagedOutput(), true);
    assert.equal(toolsetOf([{ integration: "research" }, { integration: "refinement" }]).keepsStagedOutput(), false);
    assert.equal(toolsetOf([]).keepsStagedOutput(), false);
  });
});
