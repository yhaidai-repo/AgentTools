import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CatalogModel } from "@agenttools/config";
import { modelLabelOf } from "./modelLabel";

const CATALOG: CatalogModel[] = [{ provider: "openai-codex", model: "gpt-6.1-sol", label: "GPT-6.1 Sol (Codex)" }];

describe("modelLabelOf", () => {
  it("is the catalog's label where the catalog has one", () => {
    assert.equal(modelLabelOf("gpt-6.1-sol", CATALOG), "GPT-6.1 Sol (Codex)");
    assert.equal(modelLabelOf("claude-opus-5-5"), "Claude Opus 5.5");
  });

  it("is the id itself for a model the catalog doesn't list", () => {
    assert.equal(modelLabelOf("claude-old-1", CATALOG), "claude-old-1");
  });
});
