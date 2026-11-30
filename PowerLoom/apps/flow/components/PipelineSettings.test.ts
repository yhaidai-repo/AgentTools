import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { PipelineActions } from "@/models/PipelineActions";
import type { PipelineView } from "@/models/PipelineView";
import { PipelineContext } from "./PipelineContext";
import { PipelineSettings } from "./PipelineSettings";

// The components are JSX; tsx compiles it to React.createElement, so React is in scope when they render.
Object.assign(globalThis, { React });

const actions = {} as PipelineActions;

function view(changes: Partial<PipelineView>): PipelineView {
  return { id: "FL-001", name: "F", settings: { trigger: null, approval: "ask", triggerFilter: null, schedule: null }, kind: "fixed", sharedTrigger: 0, saved: true, dirty: false, scheduleProblem: null, triggerUnsaved: false, busy: false, problems: [], collapsed: false, agentCount: 1, runningExecutionId: null, running: null, selected: false, ...changes };
}

const render = (changes: Partial<PipelineView>) => renderToStaticMarkup(createElement(PipelineSettings, { view: view(changes), actions }));

describe("a pipeline header's trigger and approval", () => {
  it("shows a muted trigger icon named Manual while the flow runs by hand only, and the Auto toggle off", () => {
    const html = render({});

    assert.match(html, /title="Trigger: Manual"/);
    assert.match(html, /class="trigger-icon"/);
    assert.match(html, /class="auto-toggle nodrag" aria-pressed="false" title="Ask: a person approves/);
  });

  it("lights the trigger icon and names the trigger while one is set, and the Auto toggle while on", () => {
    const html = render({ settings: { trigger: "ado.newBug", approval: "auto", triggerFilter: null, schedule: null } });

    assert.match(html, /title="Trigger: New bug"/);
    assert.match(html, /class="trigger-icon on"/);
    assert.match(html, /class="auto-toggle nodrag on" aria-pressed="true" title="Auto: suggested defaults are taken/);
  });

  it("names the mode the flow is in on the approval chip: Ask for an Ask flow, Auto for an Auto one", () => {
    assert.match(render({}), /aria-pressed="false"[^>]*>Ask<\/button>/);
    assert.match(render({ settings: { trigger: null, approval: "auto", triggerFilter: null, schedule: null } }), /aria-pressed="true"[^>]*>Auto<\/button>/);
  });

  it("says on the trigger chip that a changed trigger is not saved yet, and only then", () => {
    const schedule = { trigger: "schedule" as const, approval: "ask" as const, triggerFilter: null, schedule: { cron: "0 9/4 * * *", timeZone: "Asia/Bangkok" } };
    const html = render({ settings: schedule, triggerUnsaved: true });

    assert.match(html, /class="trigger-menu nodrag ui-views unsaved" title="Trigger: Schedule · Every 4 hours from 09:00\. Not saved yet: it applies when you save"/);
    assert.match(html, /<small class="trigger-unsaved">unsaved<\/small>/);
    assert.doesNotMatch(render({ settings: schedule, triggerUnsaved: false }), /unsaved/);
  });

  it("marks a shared trigger with a dot and says on hover that each flow starts a paid run, and only then", () => {
    assert.doesNotMatch(render({ sharedTrigger: 0 }), /paid run/);

    const html = render({ settings: { trigger: "ado.newPbi", approval: "ask", triggerFilter: null, schedule: null }, sharedTrigger: 2 });

    assert.match(html, /class="trigger-icon on shared"/);
    assert.match(html, /title="Trigger: New PBI\. 2 other flows use it: an event starts a paid run in each"/);
  });

  it("names a New mail trigger by the sender it waits for", () => {
    const html = render({ settings: { trigger: "mail.new", approval: "ask", triggerFilter: { sender: "vendor.test", subject: "invoice" }, schedule: null } });

    assert.match(html, /title="Trigger: New mail · vendor\.test"/);
    assert.match(html, /class="trigger-icon on"/);
  });

  it("names a Schedule trigger by how often it runs and shows its one line in the menu with the time zone", () => {
    const html = render({ settings: { trigger: "schedule", approval: "ask", triggerFilter: null, schedule: { cron: "0 9 * * 1-5", timeZone: "Europe/Kyiv" } } });

    assert.match(html, /title="Trigger: Schedule · Weekdays at 09:00"/);
    assert.match(html, /class="trigger-icon on"/);
    assert.doesNotMatch(render({ settings: { trigger: "ado.newBug", approval: "ask", triggerFilter: null, schedule: null } }), /Weekdays/);
  });

  it("names a custom schedule it cannot put in words as Custom schedule, with its cron in smaller type", () => {
    const html = render({ settings: { trigger: "schedule", approval: "ask", triggerFilter: null, schedule: { cron: "0 9 * 6 1-3", timeZone: "Europe/Kyiv" } } });

    assert.match(html, /title="Trigger: Schedule · Custom schedule \(0 9 \* 6 1-3\)"/);
    assert.match(html, /<small class="trigger-cron">0 9 \* 6 1-3<\/small>/);
  });

  it("says on the pill that a New mail filter's mailbox was removed, and not while the mailboxes could not be read", () => {
    const settings = { trigger: "mail.new" as const, approval: "ask" as const, triggerFilter: { sender: "vendor.test", mailbox: "mbx-9" }, schedule: null };
    const inWorkspace = (mailboxes: readonly { id: string; name: string }[] | null) => renderToStaticMarkup(createElement(PipelineContext.Provider, { value: { views: new Map(), actions, agentColors: [], pausedAgents: new Set<string>(), mailboxes, integrations: { ado: false, github: false } } }, createElement(PipelineSettings, { view: view({ settings }), actions })));

    assert.match(inWorkspace([{ id: "mbx-1", name: "Work" }]), /title="Trigger: New mail · vendor\.test · mailbox removed"/);
    assert.match(inWorkspace([{ id: "mbx-9", name: "Work" }]), /title="Trigger: New mail · vendor\.test"/);
    assert.match(inWorkspace(null), /title="Trigger: New mail · vendor\.test"/);
  });
});

describe("a pipeline header's trigger in a vault without a pull request source", () => {
  const settings = { trigger: "pr.assigned" as const, approval: "ask" as const, triggerFilter: null, schedule: null };
  const inVault = (integrations: { ado: boolean; github: boolean }) => renderToStaticMarkup(createElement(PipelineContext.Provider, { value: { views: new Map(), actions, agentColors: [], pausedAgents: new Set<string>(), mailboxes: null, integrations } }, createElement(PipelineSettings, { view: view({ settings }), actions })));

  it("marks a flow that already has a pull request trigger there, instead of dropping it", () => {
    assert.match(inVault({ ado: false, github: false }), /title="Trigger: PR assigned · needs Azure DevOps or GitHub"/);
  });

  it("does not mark it in a vault with GitHub or Azure DevOps", () => {
    assert.match(inVault({ ado: false, github: true }), /title="Trigger: PR assigned"/);
    assert.match(inVault({ ado: true, github: false }), /title="Trigger: PR assigned"/);
  });
});
