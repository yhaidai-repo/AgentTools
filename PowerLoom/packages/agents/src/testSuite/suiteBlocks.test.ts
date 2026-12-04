import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { emptySuiteState } from "./emptySuiteState";
import { suiteBlocks } from "./suiteBlocks";
import { blockOf, stateOf, taskWith } from "./suiteTestFixtures";

describe("suiteBlocks", () => {
  it("lists the repo's features with counts for a PBI run with no block, and no cases", () => {
    const blocks = suiteBlocks(stateOf(taskWith(null)), true);

    assert.equal(blocks.length, 1);
    assert.match(blocks[0], /^<suite-features>/);
    assert.match(blocks[0], /- AgentTools\/autotest: 2 Active, 1 Draft, 1 Retired · criteria: adoa\/autotest\/note\.md/);
    assert.match(blocks[0], /Read the features your change touches with testSuite_read/);
  });

  it("does not offer testSuite_read when the run has no grant for it", () => {
    assert.doesNotMatch(suiteBlocks(stateOf(taskWith(null)), false)[0], /testSuite_read/);
  });

  it("adds the Active and Draft cases of the block's features in full, with versions, and the feature notes as criteria", () => {
    const blocks = suiteBlocks(stateOf(taskWith(blockOf({ mode: "build", features: ["autotest"] }))), true);

    assert.equal(blocks.length, 3);
    assert.match(blocks[1], /<suite-cases>[\s\S]*### CASE-001 Open the list[\s\S]*Version of CASE-001: [0-9a-f]{12}[\s\S]*### CASE-002 Draft case/);
    assert.doesNotMatch(blocks[1], /CASE-003/);
    assert.match(blocks[2], /<criteria-notes>[\s\S]*- adoa\/autotest\/note\.md/);
  });

  it("says a run without a repo saves nothing", () => {
    assert.match(suiteBlocks({ ...emptySuiteState(), loaded: true }, true)[0], /none: this run has no repo/);
  });

  it("names a feature note of the block that is not in the vault", () => {
    const state = { ...stateOf(taskWith(blockOf({ mode: "build", notes: ["gone.md"] }))) };

    assert.match(suiteBlocks(state, true).join("\n"), /Not in the vault, so not usable: gone\.md/);
  });
});
