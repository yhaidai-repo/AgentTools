import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import { paletteAgentsOf } from "./agents";

function agent(id: string, enabled: boolean): AgentDefinition {
  return { id, label: id, description: `${id} agent`, enabled, handles: [id], canAssign: [] } as unknown as AgentDefinition;
}

describe("paletteAgentsOf", () => {
  it("leaves out a retired agent, stored and disabled as it is, and keeps the others", () => {
    const palette = paletteAgentsOf([agent("planning", true), agent("design", false), agent("autotest", false)]);

    assert.deepEqual(palette.map((entry) => [entry.id, entry.enabled]), [["planning", true], ["autotest", false]]);
  });
});
