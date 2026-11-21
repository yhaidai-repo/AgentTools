import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { modelCatalog } from "@agenttools/config";
import { modelOverridesFor } from "./modelOverridesFor";

const ROLES = { "gsd-planner": "strong", "gsd-codebase-mapper": "fast" } as const;

describe("modelOverridesFor", () => {
  it("gives a Claude run Claude models by role", () => {
    assert.deepEqual(modelOverridesFor("anthropic", ROLES), { "gsd-planner": "claude-opus-5-5", "gsd-codebase-mapper": "claude-haiku-5-5" });
  });

  it("gives a Codex run Codex models by role, never a Claude id", () => {
    const overrides = modelOverridesFor("openai-codex", ROLES);

    assert.deepEqual(overrides, { "gsd-planner": "gpt-6.1-sol", "gsd-codebase-mapper": "gpt-6.1-sol" });
    assert.ok(Object.values(overrides).every((model) => modelCatalog().find((entry) => entry.model === model)?.provider === "openai-codex"));
  });

  it("leaves every sub-agent out for a provider without models, so they take the run's own", () => {
    assert.deepEqual(modelOverridesFor("other", ROLES), {});
  });
});
