import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { PipelineActions } from "@/models/PipelineActions";
import type { PipelineView } from "@/models/PipelineView";
import { KindSwitch } from "./KindSwitch";
import { PipelineContext } from "./PipelineContext";
import { PipelineSettings } from "./PipelineSettings";

// The components are JSX; tsx compiles it to React.createElement, so React is in scope when they render.
Object.assign(globalThis, { React });

const actions = {} as PipelineActions;

function view(changes: Partial<PipelineView>): PipelineView {
  return { id: "FL-001", name: "F", settings: { trigger: null, approval: "ask", triggerFilter: null, description: "" }, kind: "fixed", sharedTrigger: 0, saved: true, dirty: false, busy: false, problems: [], collapsed: false, agentCount: 1, runningExecutionId: null, running: null, selected: false, ...changes };
}

const render = (changes: Partial<PipelineView>) => renderToStaticMarkup(createElement(PipelineSettings, { view: view(changes), actions }));

describe("a pipeline header's kind", () => {
  const renderKind = (changes: Partial<PipelineView>) => renderToStaticMarkup(createElement(KindSwitch, { view: view(changes), actions }));

  it("keeps a fixed flow's switch with the header's hidden controls", () => {
    const html = renderKind({});

    assert.match(html, /class="approval-switch nodrag reveal" role="group" aria-label="Flow kind"/);
    assert.match(html, /class="approval-option active" aria-pressed="true">Fixed</);
  });

  it("always shows an orchestrated flow's, and disables it while the flow saves", () => {
    const html = renderKind({ kind: "orchestrated", busy: true });

    assert.match(html, /class="approval-switch nodrag" role="group"/);
    assert.match(html, /class="approval-option active" aria-pressed="true" disabled="">Orchestrated</);
  });
});

describe("a pipeline header's trigger and approval", () => {
  it("shows a muted trigger icon named Manual while the flow runs by hand only, and the Ask | Auto switch on Ask", () => {
    const html = render({});

    assert.match(html, /title="Trigger: Manual"/);
    assert.match(html, /class="trigger-icon"/);
    assert.match(html, /aria-label="Approval"/);
    assert.match(html, /class="approval-option active" aria-pressed="true">Ask</);
    assert.match(html, /class="approval-option" aria-pressed="false">Auto</);
  });

  it("lights the trigger icon and names the trigger while one is set, and shows Auto", () => {
    const html = render({ settings: { trigger: "ado.newBug", approval: "auto", triggerFilter: null, description: "" } });

    assert.match(html, /title="Trigger: New bug"/);
    assert.match(html, /class="trigger-icon on"/);
    assert.match(html, /class="approval-option active" aria-pressed="true">Auto</);
  });

  it("marks a shared trigger with a dot and says on hover that each flow starts a paid run, and only then", () => {
    assert.doesNotMatch(render({ sharedTrigger: 0 }), /paid run/);

    const html = render({ settings: { trigger: "pr.assigned", approval: "ask", triggerFilter: null, description: "" }, sharedTrigger: 2 });

    assert.match(html, /class="trigger-icon on shared"/);
    assert.match(html, /title="Trigger: PR assigned\. 2 other flows use it: an event starts a paid run in each"/);
  });

  it("names a New mail trigger by the sender it waits for", () => {
    const html = render({ settings: { trigger: "mail.new", approval: "ask", triggerFilter: { sender: "vendor.test", subject: "invoice" }, description: "" } });

    assert.match(html, /title="Trigger: New mail · vendor\.test"/);
    assert.match(html, /class="trigger-icon on"/);
  });

  it("says on the pill that a New mail filter's mailbox was removed, and not while the mailboxes could not be read", () => {
    const settings = { trigger: "mail.new" as const, approval: "ask" as const, triggerFilter: { sender: "vendor.test", mailbox: "mbx-9" }, description: "" };
    const inWorkspace = (mailboxes: readonly { id: string; name: string }[] | null) => renderToStaticMarkup(createElement(PipelineContext.Provider, { value: { views: new Map(), actions, agentColors: [], pausedAgents: new Set<string>(), mailboxes } }, createElement(PipelineSettings, { view: view({ settings }), actions })));

    assert.match(inWorkspace([{ id: "mbx-1", name: "Work" }]), /title="Trigger: New mail · vendor\.test · mailbox removed"/);
    assert.match(inWorkspace([{ id: "mbx-9", name: "Work" }]), /title="Trigger: New mail · vendor\.test"/);
    assert.match(inWorkspace(null), /title="Trigger: New mail · vendor\.test"/);
  });
});
