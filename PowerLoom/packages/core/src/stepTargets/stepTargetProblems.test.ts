import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { HumanStepTarget } from "../models/HumanStepTarget";
import type { HumanTaskStep } from "../models/HumanTaskStep";
import { stepTargetProblems } from "./stepTargetProblems";

const OPTION_NAMES = ["maxTasksPerPbi", "Agent tasks per PBI", "maxDepth", "Task chain depth"];

function step(overrides: Partial<HumanTaskStep>): HumanTaskStep {
  return { action: "Open App Insights", source: "portal", resource: "App Insights orders-api (stage)", query: null, timeRange: null, reportBack: "The error count", ...overrides };
}

describe("stepTargetProblems", () => {
  it("passes steps that need no PowerLoom change and a powerloom step with its target", () => {
    const target: HumanStepTarget = { setting: "pbi.repos", adoId: 39657, add: ["MobileApi"], remove: [] };

    assert.equal(stepTargetProblems([step({})], OPTION_NAMES), null);
    assert.equal(stepTargetProblems([step({ source: "powerloom", target })], OPTION_NAMES), null);
  });

  it("refuses a powerloom step without a target, with the step number", () => {
    const problem = stepTargetProblems([step({}), step({ source: "powerloom" })], OPTION_NAMES);

    assert.equal(problem, "step 2: source powerloom needs a target");
  });

  it("refuses a target on a step of another source", () => {
    const problem = stepTargetProblems([step({ target: { setting: "page", page: "vault-repos" } })], OPTION_NAMES);

    assert.equal(problem, "step 1: a target needs source powerloom");
  });

  it("refuses the FX-286 step: an option raised in prose with source other", () => {
    const prose = step({ source: "other", action: "Raise Agent tasks per PBI to 25", resource: "better-refinement Config" });

    assert.match(stepTargetProblems([prose], OPTION_NAMES) ?? "", /^step 1: this is a PowerLoom setting: source powerloom with its target$/);
  });

  it("refuses an option named by its key and an agent budget named in prose, whatever the source", () => {
    const byKey = step({ action: "Set maxDepth to 4 for planning" });
    const budget = step({ source: "other", action: "Raise the daily budget of the planning agent" });

    assert.equal(stepTargetProblems([byKey, budget], OPTION_NAMES), "step 1: this is a PowerLoom setting: source powerloom with its target; step 2: this is a PowerLoom setting: source powerloom with its target");
  });
});
