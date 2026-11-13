import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { agentColorOf } from "./agentColors";

const agents = [{ id: "research" }, { id: "planning", color: "#12ab34" }, { id: "coding" }];

describe("agentColorOf", () => {
  it("gives an agent without a chosen colour the palette colour of its slot", () => {
    assert.equal(agentColorOf(agents, "research"), "var(--series-1)");
    assert.equal(agentColorOf(agents, "coding"), "var(--series-3)");
  });

  it("gives an agent the colour chosen for it, whatever its slot", () => {
    assert.equal(agentColorOf(agents, "planning"), "#12ab34");
  });

  it("keeps the slot colours of the other agents when one is chosen", () => {
    assert.equal(agentColorOf(agents.map((agent) => ({ id: agent.id })), "coding"), agentColorOf(agents, "coding"));
  });

  it("gives an agent that is not in the list the slot past the end", () => {
    assert.equal(agentColorOf(agents, "unknown"), "var(--series-4)");
  });

  it("draws an agent past the twelfth slot in the neutral colour, unless a colour is chosen for it", () => {
    const many = Array.from({ length: 14 }, (_, index) => (index === 13 ? { id: "agent-13", color: "#abcdef" } : { id: `agent-${index}` }));

    assert.equal(agentColorOf(many, "agent-12"), "var(--muted)");
    assert.equal(agentColorOf(many, "agent-13"), "#abcdef");
  });
});
