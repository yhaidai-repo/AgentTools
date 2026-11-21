import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { gsdModelsProblem } from "./gsdModelsProblem";

describe("gsdModelsProblem", () => {
  it("accepts a task without gsdModels and catalog models of the run's provider", () => {
    assert.equal(gsdModelsProblem(null, "anthropic"), null);
    assert.equal(gsdModelsProblem({ gsdModels: { executor: "claude-sonnet-5-5", verifier: "claude-opus-5-5" } }, "anthropic"), null);
  });

  it("refuses gsdModels on a Codex run, whose GSD runtime ignores per-sub-agent models, and accepts a Codex run without them", () => {
    assert.match(gsdModelsProblem({ gsdModels: { executor: "gpt-6.1-sol", verifier: "gpt-6-astra" } }, "openai-codex") ?? "", /sets executor and verifier, but the Codex GSD runtime ignores per-sub-agent models/);
    assert.equal(gsdModelsProblem({ gsdModels: { executor: "", verifier: 7 } }, "openai-codex"), null);
    assert.equal(gsdModelsProblem({}, "openai-codex"), null);
  });

  it("refuses a model the catalog doesn't list", () => {
    assert.match(gsdModelsProblem({ gsdModels: { executor: "claude-made-up" } }, "anthropic") ?? "", /gsdModels executor: model "claude-made-up" isn't in the catalog/);
  });

  it("refuses a model of another provider than the run's", () => {
    assert.match(gsdModelsProblem({ gsdModels: { verifier: "gpt-6.1-sol" } }, "anthropic") ?? "", /gsdModels verifier: model "gpt-6.1-sol" isn't a model of anthropic/);
  });
});
