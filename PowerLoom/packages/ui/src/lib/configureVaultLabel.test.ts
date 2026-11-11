import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { configureVaultLabel } from "./configureVaultLabel";

describe("the label of a vault's setup button", () => {
  it("offers Configure on a vault the agent app hasn't set up", () => {
    assert.equal(configureVaultLabel("Claude", false), "Configure with Claude");
  });

  it("offers Reconfigure on a vault the agent app already set up", () => {
    assert.equal(configureVaultLabel("Codex", true), "Reconfigure with Codex");
  });
});
