import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { FlowSettings } from "@/models/FlowSettings";
import { FLOW_TRIGGERS, NO_SETTINGS, approvalLabel, approvalToggleTitle, isTriggerUnsaved, needsPullRequestSource, nextRunNote, triggerChoicesOf, TRIGGER_LABELS, sharedTriggerCount, scheduleKey, scheduleProblemOf, sharedTriggerNote, startedByLabel, triggerCronNote, triggerFilterKey, triggerName, triggerSummary } from "./flowSettings";

describe("a flow's trigger and approval", () => {
  it("labels every trigger in plain words", () => {
    assert.deepEqual(FLOW_TRIGGERS.map((trigger) => TRIGGER_LABELS[trigger]), ["New bug", "New PBI", "PR assigned", "New PR comment", "New mail", "New draft", "Schedule"]);
  });

  it("names no trigger Manual and a trigger by its label", () => {
    assert.equal(triggerName(null), "Manual");
    assert.equal(triggerName("pr.assigned"), "PR assigned");
  });

  it("says what started an execution, or nothing for a run by hand", () => {
    assert.equal(startedByLabel(null), null);
    assert.equal(startedByLabel({ trigger: "ado.newBug", subject: "12345" }), "New bug 12345");
    assert.equal(startedByLabel({ trigger: "pr.newComment", subject: "9" }), "New PR comment 9");
    assert.equal(startedByLabel(null, "FX-1"), "Re-run of FX-1");
    assert.equal(startedByLabel({ trigger: "ado.newBug", subject: "12345" }, null), "New bug 12345");
    assert.equal(startedByLabel({ trigger: "schedule", subject: "Report 2026-12-02" }), "Schedule Report 2026-12-02");
  });

  it("sums a Schedule trigger up by how often it runs, and shares no event with other scheduled flows", () => {
    const schedule = (cron: string): FlowSettings => ({ ...NO_SETTINGS, trigger: "schedule", schedule: { cron } });

    assert.equal(triggerSummary(schedule("0 9 * * 1-5")), "Schedule · Weekdays at 09:00");
    assert.equal(triggerSummary(schedule("30 7 * * 3")), "Schedule · Every Wednesday at 07:30");
    assert.equal(triggerSummary(schedule("0 */6 * * *")), "Schedule · Every 6 hours");
    assert.equal(triggerSummary(schedule("0 9 1 * *")), "Schedule · Day 1 of each month at 09:00");
    assert.equal(triggerSummary(schedule("* * * * *")), "Schedule · Not valid: runs must be at least 15 minutes apart");
    assert.equal(triggerSummary(schedule("0 9 * 6 1-3")), "Schedule · Custom schedule");
    assert.equal(triggerCronNote(schedule("* * * * *")), "* * * * *");
    assert.equal(triggerCronNote(schedule("0 9 * * *")), null);
    assert.equal(triggerCronNote(NO_SETTINGS), null);
    assert.equal(scheduleProblemOf(schedule("* * * * *")), "Runs must be at least 15 minutes apart: every run is a paid one.");
    assert.equal(scheduleProblemOf(schedule("0 9 * * *")), null);
    assert.equal(scheduleProblemOf({ ...schedule("* * * * *"), trigger: "ado.newPbi" }), null);
    assert.equal(triggerSummary({ ...NO_SETTINGS, trigger: "schedule" }), "Schedule");
    assert.equal(triggerSummary(schedule("0 9/6 * * *")), "Schedule · Every 6 hours from 09:00");
    assert.equal(sharedTriggerCount("schedule", [schedule("0 9 * * *"), schedule("0 7 * * *")]), 0);
  });

  it("names the pill's times with no zone label, whatever zone the browser is in", () => {
    const weekdays: FlowSettings = { ...NO_SETTINGS, trigger: "schedule", schedule: { cron: "0 9 * * 1-5" } };

    assert.equal(triggerSummary(weekdays), "Schedule · Weekdays at 09:00");
    assert.equal(triggerSummary({ ...weekdays, schedule: { cron: "*/20 * * * *" } }), "Schedule · Every 20 minutes");
  });

  it("says when a Schedule flow runs next on the viewer's clock, its cron read in the vault's zone and no label after the times", () => {
    const daily: FlowSettings = { ...NO_SETTINGS, trigger: "schedule", schedule: { cron: "0 9 * * *" } };
    const now = new Date("2026-11-30T12:00:00Z");

    assert.equal(nextRunNote(daily, "Asia/Bangkok", "Asia/Bangkok", now), "Next: Tue 09:00 · Wed 09:00 · Thu 09:00");
    assert.equal(nextRunNote(daily, "UTC", "Asia/Bangkok", now), "Next: Tue 16:00 · Wed 16:00 · Thu 16:00");
    assert.equal(nextRunNote(daily, "UTC", null, now), "");
    assert.equal(nextRunNote({ ...daily, trigger: "ado.newBug" }, "UTC", "UTC", now), "");
  });

  it("keys the schedule by what a save sends, so a change of time or day is a change, and only a Schedule flow has one", () => {
    const schedule = (cron: string): FlowSettings => ({ ...NO_SETTINGS, trigger: "schedule", schedule: { cron } });

    assert.equal(scheduleKey(schedule(" 0 9 * * * ")), scheduleKey(schedule("0 9 * * *")));
    assert.notEqual(scheduleKey(schedule("0 9 * * *")), scheduleKey(schedule("30 9 * * *")));
    assert.equal(scheduleKey({ ...schedule("0 9 * * *"), trigger: "ado.newPbi" }), scheduleKey(NO_SETTINGS));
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

  it("marks the trigger unsaved when only one of the mailbox, sender, subject or DMARC fields changed, so the Save button appears", () => {
    const mail = (triggerFilter: FlowSettings["triggerFilter"]): FlowSettings => ({ ...NO_SETTINGS, trigger: "mail.new", triggerFilter });
    const saved = mail({ sender: "vendor.test", subject: "[PowerLoom report]" });
    const changes = [{ mailbox: "mbx-1" }, { sender: "other.test" }, { subject: "invoice" }, { requireDmarcPass: true }];

    assert.equal(isTriggerUnsaved(saved, saved), false);

    for (const change of changes) {
      assert.equal(isTriggerUnsaved(mail({ ...saved.triggerFilter, ...change }), saved), true, JSON.stringify(change));
    }
  });

  it("names the mode the flow is in on the approval chip, not the one a click would switch to", () => {
    assert.equal(approvalLabel("ask"), "Auto");
    assert.equal(approvalLabel("auto"), "Auto");
    assert.match(approvalToggleTitle("ask"), /^Ask: .*switch to Auto$/);
    assert.match(approvalToggleTitle("auto"), /^Auto: .*switch to Ask$/);
  });

  it("finds a trigger changed since the last save: another trigger, filter or schedule, but not the approval", () => {
    const daily: FlowSettings = { ...NO_SETTINGS, trigger: "schedule", schedule: { cron: "0 9 * * *" } };

    assert.equal(isTriggerUnsaved(daily, daily), false);
    assert.equal(isTriggerUnsaved({ ...daily, schedule: { cron: "0 9/4 * * *" } }, daily), true);
    assert.equal(isTriggerUnsaved({ ...daily, trigger: "ado.newBug", schedule: null }, daily), true);
    assert.equal(isTriggerUnsaved({ ...daily, approval: "auto" }, daily), false);
    assert.equal(isTriggerUnsaved({ ...NO_SETTINGS, trigger: "mail.new", triggerFilter: { sender: "a.test" } }, { ...NO_SETTINGS, trigger: "mail.new", triggerFilter: { sender: "b.test" } }), true);
  });

  it("counts a flow never saved as changed only once it has a trigger", () => {
    assert.equal(isTriggerUnsaved(NO_SETTINGS, null), false);
    assert.equal(isTriggerUnsaved({ ...NO_SETTINGS, trigger: "pr.assigned" }, null), true);
  });
});

describe("the triggers a vault's menu offers", () => {
  const NEITHER = { ado: false, github: false };

  it("leaves the pull request triggers out of a vault with neither Azure DevOps nor GitHub, keeping New bug and New PBI", () => {
    assert.deepEqual(triggerChoicesOf(NEITHER, null), [null, "ado.newBug", "ado.newPbi", "mail.new", "vault.newDraft", "schedule"]);
  });

  it("keeps the pull request trigger a flow already has there, so the menu marks it", () => {
    assert.ok(triggerChoicesOf(NEITHER, "pr.assigned").includes("pr.assigned"));
    assert.equal(triggerChoicesOf(NEITHER, "pr.assigned").includes("pr.newComment"), false);
    assert.equal(needsPullRequestSource("pr.assigned", NEITHER), true);
  });

  it("offers every trigger in a vault with Azure DevOps or with GitHub", () => {
    assert.equal(triggerChoicesOf({ ado: true, github: false }, null).length, FLOW_TRIGGERS.length + 1);
    assert.equal(triggerChoicesOf({ ado: false, github: true }, null).length, FLOW_TRIGGERS.length + 1);
    assert.equal(needsPullRequestSource("pr.newComment", { ado: false, github: true }), false);
  });
});
