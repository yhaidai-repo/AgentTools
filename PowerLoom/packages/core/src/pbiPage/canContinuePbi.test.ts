import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { canContinuePbi } from "./canContinuePbi";

function detailOf(pipelineStatus: string, plan: unknown, design: unknown) {
  return { pbi: { pipelineStatus }, plan, design };
}

describe("canContinuePbi", () => {
  it("is true once there is a plan", () => {
    assert.equal(canContinuePbi(detailOf("planned", { id: 1 }, null)), true);
  });

  it("is true once there is a design from before planning", () => {
    assert.equal(canContinuePbi(detailOf("refined", null, { id: 1 })), true);
  });

  it("is true when refinement alone made the PBI ready for dev", () => {
    assert.equal(canContinuePbi(detailOf("ready-for-dev", null, null)), true);
  });

  it("is false before any of them", () => {
    assert.equal(canContinuePbi(detailOf("refining", null, null)), false);
  });
});
