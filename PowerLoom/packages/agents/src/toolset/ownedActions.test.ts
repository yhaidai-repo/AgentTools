import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { capabilityOf, ownedActions } from "@powerloom/core";
import { AGENT_DEFAULTS } from "../agentDefaults";
import { grantSource } from "./toolSources";

describe("the Tools tab's Actions from the shipped specs", () => {
  const actions = ownedActions(AGENT_DEFAULTS);

  it("lists every owned grant once with its owning agent", () => {
    assert.deepEqual(actions.map((action) => [action.key, action.owner]), [
      ["researchResult", "better-research"],
      ["writeNotes", "tech-writer"],
      ["reviewVault", "vault-review"],
      ["writePlan", "planning"],
      ["writeImplementation", "implementation"],
      ["writeRefinement", "better-refinement"],
      ["reviewPullRequests", "better-review"],
      ["writeDemonstrations", "demonstration"],
      ["inspectionReport", "inspector"],
      ["reportDesk", "report-desk"],
      ["writeTestReports", "autotest"],
    ]);
    assert.equal(actions.find((action) => action.key === "writeRefinement")?.ownerName, "Better Refinement");
  });

  it("puts the tools an owner's run is given under its owned grant in actions, and a shared grant's elsewhere", () => {
    const owner = AGENT_DEFAULTS.find((agent) => agent.id === "better-refinement")!;

    assert.equal(capabilityOf({ name: "write_refinement", source: grantSource(owner, "writeRefinement") }, actions), "actions");
    assert.equal(capabilityOf({ name: "write_plan", source: grantSource(owner, "writePlan") }, actions), "actions");
    assert.equal(capabilityOf({ name: "sql_query", source: grantSource(owner, "readSql") }, actions), "data");
  });
});
