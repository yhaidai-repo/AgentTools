import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fixAgentOf } from "./fixAgent";

describe("the agent that takes fix tasks", () => {
  it("is the enabled agent that handles fix, else the one that does while off, else none", () => {
    const planning = { id: "planning", enabled: true, handles: ["planning"] };
    const off = { id: "implementation", enabled: false, handles: ["implement", "fix"] };
    const on = { id: "second", enabled: true, handles: ["fix"] };

    assert.equal(fixAgentOf([planning, off, on])?.id, "second");
    assert.equal(fixAgentOf([planning, off])?.id, "implementation");
    assert.equal(fixAgentOf([planning]), null);
  });
});
