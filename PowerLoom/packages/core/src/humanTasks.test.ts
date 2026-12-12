import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderHumanTaskBody, sourceLabel } from "./humanTasks";
import type { HumanTaskStep } from "./models/HumanTaskStep";

const PORTAL: HumanTaskStep = { action: "Open App Insights", source: "portal", resource: "orders-api (stage)", query: null, timeRange: null, reportBack: "The error count" };
const REPOS: HumanTaskStep = {
  action: "Add MobileApi to the PBI's repos",
  source: "powerloom",
  resource: "PBI-39657 repos",
  query: null,
  timeRange: null,
  reportBack: "Say when it is saved",
  target: { setting: "pbi.repos", adoId: 39657, add: ["MobileApi"], remove: [] },
};

describe("renderHumanTaskBody", () => {
  it("shows a step's target as a Changes line after where it is done", () => {
    const body = renderHumanTaskBody({ why: "The PBI needs the repo", solves: "No mobile code is found", steps: [REPOS] });

    assert.match(body, /\*\*Where:\*\* PowerLoom: PBI-39657 repos\n\n\*\*Changes:\*\* PBI-39657 repos: add MobileApi\n\n\*\*Report back:\*\*/);
  });

  it("leaves the Changes line out of a step without a target", () => {
    const body = renderHumanTaskBody({ why: "Why", solves: "Solves", steps: [PORTAL] });

    assert.equal(body.includes("**Changes:**"), false);
  });
});

describe("sourceLabel", () => {
  it("names the powerloom source", () => {
    assert.equal(sourceLabel("powerloom"), "PowerLoom");
  });
});
