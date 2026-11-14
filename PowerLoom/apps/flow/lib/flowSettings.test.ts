import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { FlowSettings } from "@/models/FlowSettings";
import { FLOW_TRIGGERS, NO_SETTINGS, TRIGGER_LABELS, sharedTriggerCount, sharedTriggerNote, startedByLabel, triggerFilterKey, triggerName, triggerSummary } from "./flowSettings";

describe("a flow's trigger and approval", () => {
  it("labels every trigger in plain words", () => {
    assert.deepEqual(FLOW_TRIGGERS.map((trigger) => TRIGGER_LABELS[trigger]), ["New bug", "New PBI", "PR assigned", "New PR comment", "New mail", "New draft"]);
  });

  it("names no trigger Manual and a trigger by its label", () => {
    assert.equal(triggerName(null), "Manual");
    assert.equal(triggerName("pr.assigned"), "PR assigned");
  });

  it("says what started an execution, or nothing for a run by hand", () => {
    assert.equal(startedByLabel(null), null);
    assert.equal(startedByLabel({ trigger: "ado.newBug", subject: "12345" }), "New bug 12345");
    assert.equal(startedByLabel({ trigger: "pr.newComment", subject: "9" }), "New PR comment 9");
    assert.equal(startedByLabel(null, "FX-1"), "Start over of FX-1");
    assert.equal(startedByLabel({ trigger: "ado.newBug", subject: "12345" }, null), "New bug 12345");
  });

  it("counts the other flows that share the trigger and notes the paid run per flow", () => {
    const others = [{ ...NO_SETTINGS, trigger: "ado.newBug" as const }, { ...NO_SETTINGS, trigger: "pr.assigned" as const, approval: "auto" as const }, null, { ...NO_SETTINGS, trigger: "ado.newBug" as const, approval: "auto" as const }];

    assert.equal(sharedTriggerCount("ado.newBug", others), 2);
    assert.equal(sharedTriggerCount("ado.newPbi", others), 0);
    assert.equal(sharedTriggerCount(null, others), 0);
    assert.equal(sharedTriggerNote(0), null);
    assert.match(sharedTriggerNote(1) ?? "", /^1 other flow uses it: an event starts a paid run in each$/);
    assert.match(sharedTriggerNote(2) ?? "", /^2 other flows use it/);
  });

  it("sums a New mail trigger up by the sender it waits for, else the subject, and shortens a long one", () => {
    const mail = (triggerFilter: FlowSettings["triggerFilter"]): FlowSettings => ({ ...NO_SETTINGS, trigger: "mail.new", triggerFilter });

    assert.equal(triggerSummary(NO_SETTINGS), "Manual");
    assert.equal(triggerSummary(mail(null)), "New mail");
    assert.equal(triggerSummary(mail({ sender: " vendor.test ", subject: "invoice" })), "New mail · vendor.test");
    assert.equal(triggerSummary(mail({ sender: "", subject: "invoice" })), 'New mail · "invoice"');
    assert.equal(triggerSummary(mail({ sender: "a-very-long-sender-name@a-very-long-domain.example.com" })), "New mail · a-very-long-sender-name@a-v…");
    assert.equal(triggerSummary(mail({ sender: "vendor.test" }), true), "New mail · vendor.test · mailbox removed");
    assert.equal(triggerSummary(mail(null), true), "New mail · mailbox removed");
    assert.equal(triggerSummary(NO_SETTINGS, true), "Manual");
  });

  it("keys the filter by what a save sends: blank texts are none, and only New mail has one", () => {
    const mail = (triggerFilter: FlowSettings["triggerFilter"]): FlowSettings => ({ ...NO_SETTINGS, trigger: "mail.new", triggerFilter });

    assert.equal(triggerFilterKey(mail({ sender: "  ", subject: "", mailbox: "", requireDmarcPass: false })), triggerFilterKey(mail(null)));
    assert.notEqual(triggerFilterKey(mail({ sender: "vendor.test" })), triggerFilterKey(mail({ sender: "vendor.test", requireDmarcPass: true })));
    assert.notEqual(triggerFilterKey(mail({ sender: "vendor.test" })), triggerFilterKey(mail({ sender: "vendor.test", mailbox: "mbx-1" })));
    assert.equal(triggerFilterKey({ ...NO_SETTINGS, trigger: "ado.newPbi", triggerFilter: { sender: "vendor.test" } }), triggerFilterKey(NO_SETTINGS));
  });
});
