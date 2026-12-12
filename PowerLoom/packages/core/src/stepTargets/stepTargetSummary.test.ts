import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { stepTargetSummary } from "./stepTargetSummary";

describe("stepTargetSummary", () => {
  it("says what each setting changes in one line", () => {
    assert.equal(stepTargetSummary({ setting: "pbi.repos", adoId: 39657, add: ["MobileApi"], remove: [] }), "PBI-39657 repos: add MobileApi");
    assert.equal(stepTargetSummary({ setting: "pbi.repos", adoId: 39657, add: ["MobileApi", "Sdk"], remove: ["Web"] }), "PBI-39657 repos: add MobileApi, Sdk; remove Web");
    assert.equal(stepTargetSummary({ setting: "pbi.skills", adoId: 7, add: [{ name: "mobile", reason: "App work" }], remove: [] }), "PBI-7 skills: add mobile");
    assert.equal(stepTargetSummary({ setting: "pbi.branch", adoId: 7, branch: "feature/7-x", base: "release/1" }), "PBI-7 work branch → feature/7-x from release/1");
    assert.equal(stepTargetSummary({ setting: "agent.option", agentId: "better-refinement", key: "maxTasksPerPbi", value: 25 }), "better-refinement option maxTasksPerPbi → 25");
    assert.equal(stepTargetSummary({ setting: "agent.budget", agentId: "planning", perRunUsd: null, dailyUsd: 20 }), "planning budget → $20 per day");
  });

  it("names the page a step opens, with its agent or PBI where it has one", () => {
    assert.equal(stepTargetSummary({ setting: "page", page: "vault-repos" }), "open Configuration → Repos");
    assert.equal(stepTargetSummary({ setting: "page", page: "agent-config", agentId: "planning" }), "open planning Config → Options");
    assert.equal(stepTargetSummary({ setting: "page", page: "pbi-branch", adoId: 39657 }), "open PBI-39657 Work branch");
  });
});
