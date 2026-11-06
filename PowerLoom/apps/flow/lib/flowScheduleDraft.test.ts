import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { draftOf, type ScheduleForm } from "./flowScheduleDraft";

function form(overrides: Partial<ScheduleForm> = {}): ScheduleForm {
  return { id: null, name: "Nightly report", cron: "0 7 * * 1", enabled: true, description: "Check the retries", acceptanceCriteria: "Lists every retry", pbi: null, repos: ["Api"], ...overrides };
}

describe("draftOf", () => {
  it("sends a schedule that was switched off as off", () => {
    assert.equal(draftOf("FL-001", form({ enabled: false })).enabled, false);
  });

  it("sends a schedule that is on as on", () => {
    assert.equal(draftOf("FL-001", form()).enabled, true);
  });

  it("carries the flow and every field of the form", () => {
    assert.deepEqual(draftOf("FL-001", form({ id: 4, pbi: "70511" })), { id: 4, flowId: "FL-001", name: "Nightly report", cron: "0 7 * * 1", enabled: true, description: "Check the retries", acceptanceCriteria: "Lists every retry", pbi: "70511", repos: ["Api"] });
  });
});
