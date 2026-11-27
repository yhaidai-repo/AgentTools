import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { promoteInputOf, promotedMessage, retireInputOf, retiredMessage } from "./codeRuleChanges";

describe("retiring a rule", () => {
  it("leaves out the repo of a global rule and an empty replacement", () => {
    const input = retireInputOf("v", { repo: null, id: "GR-001", reason: "gone", replacedBy: null });

    assert.deepEqual(input, { vault: "v", id: "GR-001", reason: "gone" });
  });

  it("names the repo and the replacement when there are some", () => {
    const input = retireInputOf("v", { repo: "api", id: "RV-004", reason: "gone", replacedBy: "GR-003" });

    assert.deepEqual(input, { vault: "v", repo: "api", id: "RV-004", reason: "gone", replacedBy: "GR-003" });
  });

  it("says which rule was retired", () => {
    assert.equal(retiredMessage("RV-004"), "RV-004 retired.");
  });
});

describe("making a global rule", () => {
  it("keeps repoPart only for the copies that keep a part", () => {
    const input = promoteInputOf("v", {
      category: "Naming",
      rule: "Name things well",
      appliesTo: "all",
      why: "clarity",
      rules: [{ repo: "api", id: "RV-001", repoPart: null }, { repo: "web", id: "RV-002", repoPart: "Only for web" }],
    });

    assert.deepEqual(input.rules, [{ repo: "api", id: "RV-001" }, { repo: "web", id: "RV-002", repoPart: "Only for web" }]);
    assert.equal(input.vault, "v");
    assert.equal(input.category, "Naming");
  });

  it("lists the retired and trimmed copies and omits an empty part", () => {
    assert.equal(promotedMessage({ id: "GR-005", retired: ["api RV-001"], trimmed: ["web RV-002"] }), "GR-005 added to the global rules; retired: api RV-001; trimmed: web RV-002.");
    assert.equal(promotedMessage({ id: "GR-005", retired: ["api RV-001"], trimmed: [] }), "GR-005 added to the global rules; retired: api RV-001.");
    assert.equal(promotedMessage({ id: "GR-005", retired: [], trimmed: [] }), "GR-005 added to the global rules.");
  });
});
