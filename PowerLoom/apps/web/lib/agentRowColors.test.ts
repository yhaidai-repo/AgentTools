import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { agentRowColors } from "./agentRowColors";

const palette = [{ id: "code-review" }, { id: "coding" }, { id: "design" }, { id: "planning" }, { id: "research", color: "#12ab34" }];

describe("agentRowColors", () => {
  it("gives an agent the same colour whether or not retired agents are shown", () => {
    const withRetired = agentRowColors(palette, palette);
    const withoutRetired = agentRowColors(palette.filter((agent) => agent.id !== "code-review" && agent.id !== "design"), palette);

    for (const [id, color] of withoutRetired) {
      assert.equal(color, withRetired.get(id));
    }

    assert.equal(withoutRetired.get("planning"), "var(--series-4)");
    assert.equal(withoutRetired.get("research"), "#12ab34");
  });
});
