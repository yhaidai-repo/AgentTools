import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { stepTargetInput } from "./stepTargetInput";

describe("stepTargetInput", () => {
  it("parses each setting with the fields it needs", () => {
    const targets = [
      { setting: "pbi.repos", adoId: 39657, add: ["MobileApi"] },
      { setting: "pbi.skills", adoId: 39657, add: [{ name: "mobile", reason: "The PBI changes the app" }], remove: ["web"] },
      { setting: "pbi.branch", adoId: 39657, branch: "feature/39657-mobile" },
      { setting: "agent.option", agentId: "better-refinement", key: "maxTasksPerPbi", value: 25 },
      { setting: "agent.budget", agentId: "better-refinement", perRunUsd: 3, dailyUsd: null },
      { setting: "page", page: "vault-repos" },
    ];

    targets.forEach((target) => assert.equal(stepTargetInput.safeParse(target).success, true, JSON.stringify(target)));
  });

  it("fills what an agent leaves out: the other list of a repos change and the base of a branch", () => {
    const repos = stepTargetInput.parse({ setting: "pbi.repos", adoId: 39657, add: ["MobileApi"] });
    const branch = stepTargetInput.parse({ setting: "pbi.branch", adoId: 39657, branch: "feature/39657-mobile" });

    assert.deepEqual(repos, { setting: "pbi.repos", adoId: 39657, add: ["MobileApi"], remove: [] });
    assert.equal((branch as { base: string | null }).base, null);
  });

  it("takes a budget with only one of its two values", () => {
    const budget = stepTargetInput.parse({ setting: "agent.budget", agentId: "planning", dailyUsd: 20 });

    assert.deepEqual(budget, { setting: "agent.budget", agentId: "planning", perRunUsd: null, dailyUsd: 20 });
  });

  it("refuses a PBI change without its PBI and one that changes nothing", () => {
    assert.equal(stepTargetInput.safeParse({ setting: "pbi.repos", add: ["MobileApi"] }).success, false);
    assert.equal(stepTargetInput.safeParse({ setting: "pbi.repos", adoId: 39657 }).success, false);
    assert.equal(stepTargetInput.safeParse({ setting: "pbi.skills", adoId: 39657, add: [], remove: [] }).success, false);
    assert.equal(stepTargetInput.safeParse({ setting: "pbi.branch", adoId: 0, branch: "feature/x" }).success, false);
  });

  it("refuses an unknown setting or page, an option without its key and a budget that sets nothing or is negative", () => {
    assert.equal(stepTargetInput.safeParse({ setting: "pbi.title", adoId: 1 }).success, false);
    assert.equal(stepTargetInput.safeParse({ setting: "page", page: "somewhere" }).success, false);
    assert.equal(stepTargetInput.safeParse({ setting: "agent.option", agentId: "planning", value: 5 }).success, false);
    assert.equal(stepTargetInput.safeParse({ setting: "agent.option", agentId: "planning", key: "maxDepth", value: Number.POSITIVE_INFINITY }).success, false);
    assert.equal(stepTargetInput.safeParse({ setting: "agent.budget", agentId: "planning", perRunUsd: null, dailyUsd: null }).success, false);
    assert.equal(stepTargetInput.safeParse({ setting: "agent.budget", agentId: "planning", perRunUsd: -1, dailyUsd: null }).success, false);
  });

  it("refuses a page link whose agent or PBI is missing", () => {
    assert.equal(stepTargetInput.safeParse({ setting: "page", page: "agent-config" }).success, false);
    assert.equal(stepTargetInput.safeParse({ setting: "page", page: "pbi-branch" }).success, false);
    assert.equal(stepTargetInput.safeParse({ setting: "page", page: "agent-config", agentId: "planning" }).success, true);
    assert.equal(stepTargetInput.safeParse({ setting: "page", page: "pbi-repos", adoId: 39657 }).success, true);
  });
});
