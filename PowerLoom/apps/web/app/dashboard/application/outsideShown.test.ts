import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { hasAdoOn, outsideShown } from "./outsideShown";

const OUTSIDE = [{ component: "sql-server" }, { component: "ado" }, { component: "confluence" }];

describe("outsideShown", () => {
  it("leaves Azure DevOps out of a vault without its integration", () => {
    assert.deepEqual(outsideShown(OUTSIDE, false).map((entry) => entry.component), ["sql-server", "confluence"]);
  });

  it("keeps every row of a vault with Azure DevOps", () => {
    assert.deepEqual(outsideShown(OUTSIDE, true), OUTSIDE);
  });
});

describe("hasAdoOn", () => {
  it("is on only for a vault whose integration is complete and switched on", () => {
    assert.equal(hasAdoOn({ adoConfigured: true, adoEnabled: true }), true);
    assert.equal(hasAdoOn({ adoConfigured: true, adoEnabled: false }), false);
    assert.equal(hasAdoOn({ adoConfigured: false, adoEnabled: false }), false);
    assert.equal(hasAdoOn(null), false);
  });
});
