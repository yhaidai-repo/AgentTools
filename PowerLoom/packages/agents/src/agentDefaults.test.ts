import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { refreshSystemAgent, validateAgent } from "@agenttools/config";
import { AGENT_DESCRIPTION_MAX } from "@powerloom/core";
import { AGENT_DEFAULTS } from "./agentDefaults";

describe("the shipped agents", () => {
  // The Config page sends every field on Save: a shipped description agent.update refuses would fail every save.
  it("have descriptions agent.update takes", () => {
    assert.deepEqual(AGENT_DEFAULTS.filter((agent) => agent.description.length > AGENT_DESCRIPTION_MAX).map((agent) => agent.id), []);
  });

  // The "PowerLoom tools (live test)" switch was removed (user request 2026-11-09); configs stored before still carry it.
  it("drop the removed powerloomLiveTest switch from a stored config, which then still saves", () => {
    const shipped = AGENT_DEFAULTS[0]!;
    const stored = {
      ...shipped,
      capabilities: { ...shipped.capabilities, integrations: { ...shipped.capabilities.integrations, powerloomLiveTest: true } },
      integrationSpecs: [...shipped.integrationSpecs, { key: "powerloomLiveTest", label: "PowerLoom tools (live test)", description: "removed" }],
    };

    const refreshed = refreshSystemAgent(stored, shipped, new Set()).agent;
    const checked = validateAgent(refreshed);

    assert.equal("powerloomLiveTest" in refreshed.capabilities.integrations, false);
    assert.deepEqual(refreshed.integrationSpecs.filter((spec) => spec.key === "powerloomLiveTest"), []);
    assert.deepEqual(checked.ok ? [] : checked.errors, []);
  });
});
