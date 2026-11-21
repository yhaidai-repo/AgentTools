import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { modelProblemOf } from "./modelProblemOf";

describe("modelProblemOf", () => {
  it("has none for a task without models and for catalog models that fit the run", () => {
    assert.equal(modelProblemOf({}, "anthropic"), null);
    assert.equal(modelProblemOf({ runModel: { model: "gpt-6.1-sol" } }, "openai-codex"), null);
    assert.equal(modelProblemOf({ gsdModels: { executor: "claude-sonnet-5-5" } }, "anthropic"), null);
  });

  it("blocks a chosen model the catalog doesn't list", () => {
    assert.match(modelProblemOf({ runModel: { model: "claude-made-up" } }, "anthropic") ?? "", /isn't in the catalog/);
  });

  it("blocks GSD models of another provider than the run's effective one", () => {
    assert.match(modelProblemOf({ gsdModels: { executor: "gpt-6.1-sol" } }, "anthropic") ?? "", /gsdModels executor/);
  });

  it("blocks gsdModels on a task whose chosen model puts the run on Codex", () => {
    assert.match(modelProblemOf({ runModel: { model: "gpt-6.1-sol" }, gsdModels: { executor: "claude-opus-5-5" } }, "openai-codex") ?? "", /Codex GSD runtime ignores/);
  });
});
