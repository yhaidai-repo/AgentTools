import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { submitFindingCommand } from "./submitFindingCommand";

const BASE = { itemId: "F-1", adoId: null, type: "issue", project: "shop", title: "Archiver skips orders", text: "It skips orders without an expiry." };

describe("finding.submit", () => {
  it("carries impact, suggested action and evidence from the finding into the submit", () => {
    const input = submitFindingCommand.input.parse({ ...BASE, impact: " Orders stay open. ", action: "Archive after 30 days.", evidence: ["RUN-812"] });

    assert.equal(input.impact, "Orders stay open.");
    assert.equal(input.action, "Archive after 30 days.");
    assert.deepEqual(input.evidence, ["RUN-812"]);
  });

  it("leaves the parts out for a finding from before them", () => {
    const input = submitFindingCommand.input.parse(BASE);

    assert.equal(input.impact, null);
    assert.equal(input.action, null);
    assert.deepEqual(input.evidence, []);
  });

  it("teaches the parts in its description", () => {
    assert.match(submitFindingCommand.description, /impact, suggested action and evidence/);
  });
});
