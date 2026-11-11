import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { FLOW_TRIGGERS, TRIGGER_LABELS, sharedTriggerCount, sharedTriggerNote, startedByLabel, triggerOf, triggerValue } from "./flowSettings";

describe("a flow's trigger and approval", () => {
  it("labels every trigger in plain words", () => {
    assert.deepEqual(FLOW_TRIGGERS.map((trigger) => TRIGGER_LABELS[trigger]), ["New bug", "New PBI", "New ADO task", "PR assigned", "New PR comment"]);
  });

  it("maps the select's empty value to no trigger and keeps a known one", () => {
    assert.equal(triggerOf(""), null);
    assert.equal(triggerOf("ado.newBug"), "ado.newBug");
    assert.equal(triggerOf("pr.merged"), null);
    assert.equal(triggerValue(null), "");
    assert.equal(triggerValue("pr.assigned"), "pr.assigned");
  });

  it("says what started an execution, or nothing for a run by hand", () => {
    assert.equal(startedByLabel(null), null);
    assert.equal(startedByLabel({ trigger: "ado.newBug", subject: "12345" }), "New bug 12345");
    assert.equal(startedByLabel({ trigger: "pr.newComment", subject: "9" }), "New PR comment 9");
    assert.equal(startedByLabel(null, "FX-1"), "Start over of FX-1");
    assert.equal(startedByLabel({ trigger: "ado.newBug", subject: "12345" }, null), "New bug 12345");
  });

  it("counts the other flows that share the trigger and notes the paid run per flow", () => {
    const others = [{ trigger: "ado.newBug" as const, approval: "ask" as const }, { trigger: "pr.assigned" as const, approval: "auto" as const }, null, { trigger: "ado.newBug" as const, approval: "auto" as const }];

    assert.equal(sharedTriggerCount("ado.newBug", others), 2);
    assert.equal(sharedTriggerCount("ado.newPbi", others), 0);
    assert.equal(sharedTriggerCount(null, others), 0);
    assert.equal(sharedTriggerNote(0), null);
    assert.match(sharedTriggerNote(1) ?? "", /^1 other flow uses it: an event starts a paid run in each$/);
    assert.match(sharedTriggerNote(2) ?? "", /^2 other flows use it/);
  });
});
