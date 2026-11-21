import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CatalogModel } from "@agenttools/config";
import { modelPickerOf } from "./modelPicker";

const CATALOG: CatalogModel[] = [
  { provider: "anthropic", model: "claude-opus-5-5", label: "Claude Opus 5.5" },
  { provider: "openai-codex", model: "gpt-6.1-sol", label: "GPT-6.1 Sol (Codex)" },
  { provider: "anthropic", model: "claude-haiku-5-5", label: "Claude Haiku 5.5" },
];

describe("modelPickerOf", () => {
  it("lists every catalog model under its provider, Claude and Codex, with the catalog's labels", () => {
    const { groups } = modelPickerOf({}, CATALOG);

    assert.deepEqual(groups, [
      { label: "Claude", options: [{ value: "claude-opus-5-5", label: "Claude Opus 5.5" }, { value: "claude-haiku-5-5", label: "Claude Haiku 5.5" }] },
      { label: "Codex", options: [{ value: "gpt-6.1-sol", label: "GPT-6.1 Sol (Codex)" }] },
    ]);
  });

  it("names the agent's model on the default option of each type, by the catalog's label", () => {
    const picker = modelPickerOf({ research: "claude-opus-5-5", implement: "gpt-6.1-sol" }, CATALOG);

    assert.deepEqual(picker.defaultLabels, { research: "Agent's model (Claude Opus 5.5)", implement: "Agent's model (GPT-6.1 Sol (Codex))" });
  });

  it("names an agent's model the catalog doesn't list by its id, and has a plain default for a type without an agent", () => {
    const picker = modelPickerOf({ docs: "claude-made-up" }, CATALOG);

    assert.equal(picker.defaultLabels.docs, "Agent's model (claude-made-up)");
    assert.equal(picker.fallbackLabel, "Agent's model");
  });

  it("uses the bundled catalog when none is given", () => {
    const labels = modelPickerOf({}).groups.map((group) => group.label);

    assert.deepEqual(labels, ["Claude", "Codex"]);
  });
});
