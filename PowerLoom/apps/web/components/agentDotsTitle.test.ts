import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { agentDotsTitle } from "./agentDotsTitle";

describe("agentDotsTitle", () => {
  it("names the agents that have it", () => {
    assert.equal(agentDotsTitle(["planning", "design"], []), "planning, design");
  });

  it("marks the agents that loaded it without listing it", () => {
    assert.equal(agentDotsTitle(["planning"], ["chat"]), "planning; chat (loaded it, not listed)");
    assert.equal(agentDotsTitle([], ["chat"]), "chat (loaded it, not listed)");
  });
});
