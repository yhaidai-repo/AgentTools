import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import type { SkillUsage } from "./models/SkillUsage";
import { skillAgentsOf } from "./skillAgents";

function agent(id: string, enabled: boolean, skills: string[]): AgentDefinition {
  return { id, enabled, skills } as AgentDefinition;
}

function usageBy(...loaders: string[]): SkillUsage {
  return { loads: loaders.length, lastLoadedAt: null, loaders };
}

const AGENTS = [agent("better-review", true, ["code-review"]), agent("old-review", false, ["code-review"]), agent("design", true, []), agent("tech-writer", true, ["docs"])];

describe("skillAgentsOf", () => {
  it("holds a skill for the enabled agents that list it and leaves out a disabled one", () => {
    assert.deepEqual(skillAgentsOf("code-review", AGENTS, undefined), { holders: ["better-review"], loaders: [] });
  });

  it("lists an enabled agent that loaded a skill it doesn't list as a loader", () => {
    assert.deepEqual(skillAgentsOf("code-review", AGENTS, usageBy("better-review", "design")), { holders: ["better-review"], loaders: ["design"] });
  });

  it("never counts a disabled or unknown agent that loaded it", () => {
    assert.deepEqual(skillAgentsOf("code-review", AGENTS, usageBy("old-review", "removed-agent")), { holders: ["better-review"], loaders: [] });
  });

  it("names nobody for a skill no one lists or loaded", () => {
    assert.deepEqual(skillAgentsOf("architecture", AGENTS, undefined), { holders: [], loaders: [] });
  });
});
