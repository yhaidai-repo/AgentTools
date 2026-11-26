import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import { paletteAgentsOf } from "./agents";

function agent(id: string, enabled: boolean, handles: string[] = [id]): AgentDefinition {
  return { id, label: id, description: `${id} agent`, enabled, handles, canAssign: [] } as unknown as AgentDefinition;
}

describe("paletteAgentsOf", () => {
  it("leaves out a retired agent, stored and disabled as it is, and keeps the others", () => {
    const palette = paletteAgentsOf([agent("planning", true), agent("design", false), agent("autotest", false)]);

    assert.deepEqual(palette.map((entry) => [entry.id, entry.enabled]), [["planning", true], ["autotest", false]]);
  });

  it("offers an agent whose task type is its own, such as the shipped coordinator", () => {
    const palette = paletteAgentsOf([agent("coordinator", true, ["coordination"])]);

    assert.deepEqual(palette.map((entry) => [entry.id, entry.handles]), [["coordinator", ["coordination"]]]);
  });

  it("leaves out an agent that handles no task kind, which can never be a node, and keeps the others in order", () => {
    const palette = paletteAgentsOf([agent("planning", true), agent("records", true, []), agent("research", true), agent("autotest", false)]);

    assert.deepEqual(palette.map((entry) => entry.id), ["planning", "research", "autotest"]);
  });
});
