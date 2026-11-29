import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { agentColorOf } from "./agentColors";
import { isHardToRead, SERIES_HEX } from "./agentColorPick";
import { hexToOklch, hueDistance } from "./oklch";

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

  it("gives an agent past the twelfth slot a hue of its own, unless a colour is chosen for it", () => {
    const many = Array.from({ length: 14 }, (_, index) => (index === 13 ? { id: "agent-13", color: "#abcdef" } : { id: `agent-${index}` }));

    assert.match(agentColorOf(many, "agent-12"), /^#[0-9a-f]{6}$/);
    assert.equal(agentColorOf(many, "agent-13"), "#abcdef");
  });

  it("keeps the extra agents' hues apart from the palette and from each other, readable and the same on every call", () => {
    const many = Array.from({ length: 18 }, (_, index) => ({ id: `agent-${index}` }));
    const extras = many.slice(12).map((agent) => agentColorOf(many, agent.id));
    const hues = [...SERIES_HEX, ...extras].map((hex) => hexToOklch(hex).h);

    assert.equal(new Set(extras).size, extras.length);
    assert.deepEqual(extras.filter(isHardToRead), []);
    extras.forEach((hex, index) => assert.ok(nearestOther(hues, 12 + index) >= 8, `${hex} sits on another hue`));
    assert.deepEqual(many.slice(12).map((agent) => agentColorOf(many, agent.id)), extras);
  });
});

function nearestOther(hues: number[], index: number): number {
  return Math.min(...hues.filter((_, other) => other !== index).map((hue) => hueDistance(hue, hues[index])));
}
