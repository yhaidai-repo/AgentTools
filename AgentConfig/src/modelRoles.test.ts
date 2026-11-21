import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { modelCatalog } from "./catalog";
import { MODEL_ROLES, roleModel } from "./modelRoles";

describe("roleModel", () => {
  it("fills every role for every provider of the catalog with a model of that provider", () => {
    const providers = [...new Set(modelCatalog().map((entry) => entry.provider))];

    for (const provider of providers) {
      for (const role of MODEL_ROLES) {
        assert.ok(roleModel(provider, role), `${provider} has no ${role} model`);
      }
    }
  });

  it("picks Claude models for anthropic and Codex models for openai-codex", () => {
    assert.equal(roleModel("anthropic", "strong"), "claude-opus-5-5");
    assert.equal(roleModel("anthropic", "fast"), "claude-haiku-5-5");
    assert.equal(roleModel("openai-codex", "strong"), "gpt-6.1-sol");
    assert.equal(roleModel("openai-codex", "fast"), "gpt-6.1-sol");
  });

  it("is null for an unknown provider and for a pick the catalog doesn't list", () => {
    assert.equal(roleModel("other", "strong"), null);
    assert.equal(roleModel("anthropic", "fast", [{ provider: "anthropic", model: "claude-opus-5-5", label: "x" }]), null);
  });
});
