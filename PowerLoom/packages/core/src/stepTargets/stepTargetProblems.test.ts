import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { HumanStepTarget } from "../models/HumanStepTarget";
import type { HumanTaskStep } from "../models/HumanTaskStep";
import { stepTargetProblems } from "./stepTargetProblems";

const WHAT_TO_DO = "this is a PowerLoom setting: give source powerloom and its target (pbi.repos, pbi.skills, pbi.branch, agent.option, agent.budget or page)";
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

    assert.match(stepTargetProblems([prose], OPTION_NAMES) ?? "", /^step 1: this is a PowerLoom setting: give source powerloom and its target \(pbi\.repos, pbi\.skills, pbi\.branch, agent\.option, agent\.budget or page\)$/);
  });

  it("refuses an option named by its key and an agent budget named in prose, whatever the source", () => {
    const byKey = step({ action: "Set maxDepth to 4 for planning" });
    const budget = step({ source: "other", action: "Raise the daily budget of the planning agent" });

    assert.equal(stepTargetProblems([byKey, budget], OPTION_NAMES), "step 1: this is a PowerLoom setting: give source powerloom and its target (pbi.repos, pbi.skills, pbi.branch, agent.option, agent.budget or page); step 2: this is a PowerLoom setting: give source powerloom and its target (pbi.repos, pbi.skills, pbi.branch, agent.option, agent.budget or page)");
  });

  it("refuses the FX-313 step: PowerLoom's repos raised in prose with source other", () => {
    const prose = step({ source: "other", action: "Enable repository read access for the task, or preattach the repositories to the PBI", resource: "PowerLoom task/run Config" });

    assert.match(stepTargetProblems([prose], OPTION_NAMES) ?? "", /^step 1: this is a PowerLoom setting: give source powerloom and its target/);
  });

  it("refuses prose that names a PBI's repos without naming PowerLoom, and a step that only names PowerLoom", () => {
    const repos = step({ source: "ado", action: "Attach the repositories to the PBI", resource: "Azure DevOps" });
    const named = step({ source: "portal", action: "Open the PowerLoom log", resource: "PowerLoom dashboard" });

    assert.equal(stepTargetProblems([repos], OPTION_NAMES), `step 1: ${WHAT_TO_DO}`);
    assert.equal(stepTargetProblems([named], OPTION_NAMES), `step 1: ${WHAT_TO_DO}`);
  });

  it("passes a step that names a repo without a PowerLoom setting in mind", () => {
    const clone = step({ source: "other", action: "Run git pull in the repository", resource: "local checkout" });

    assert.equal(stepTargetProblems([clone], OPTION_NAMES), null);
  });
});
