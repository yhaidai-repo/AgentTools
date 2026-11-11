import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { PipelineActions } from "@/models/PipelineActions";
import type { PipelineView } from "@/models/PipelineView";
import { PipelineSettings } from "./PipelineSettings";

// The components are JSX; tsx compiles it to React.createElement, so React is in scope when they render.
Object.assign(globalThis, { React });

const actions = {} as PipelineActions;

function view(changes: Partial<PipelineView>): PipelineView {
  return { id: "FL-001", name: "F", settings: { trigger: null, approval: "ask" }, sharedTrigger: 0, saved: true, dirty: false, busy: false, problems: [], collapsed: false, agentCount: 1, runningExecutionId: null, running: null, selected: false, ...changes };
}

const render = (changes: Partial<PipelineView>) => renderToStaticMarkup(createElement(PipelineSettings, { view: view(changes), actions }));

describe("a pipeline header's trigger and approval", () => {
  it("shows a muted trigger icon named None while the flow runs by hand only, and the Ask | Auto switch on Ask", () => {
    const html = render({});

    assert.match(html, /title="Trigger: None"/);
    assert.match(html, /class="trigger-icon"/);
    assert.match(html, /aria-label="Approval"/);
    assert.match(html, /class="approval-option active" aria-pressed="true">Ask</);
    assert.match(html, /class="approval-option" aria-pressed="false">Auto</);
  });

  it("lights the trigger icon and names the trigger while one is set, and shows Auto", () => {
    const html = render({ settings: { trigger: "ado.newBug", approval: "auto" } });

    assert.match(html, /title="Trigger: New bug"/);
    assert.match(html, /class="trigger-icon on"/);
    assert.match(html, /class="approval-option active" aria-pressed="true">Auto</);
  });

  it("marks a shared trigger with a dot and says on hover that each flow starts a paid run, and only then", () => {
    assert.doesNotMatch(render({ sharedTrigger: 0 }), /paid run/);

    const html = render({ settings: { trigger: "pr.assigned", approval: "ask" }, sharedTrigger: 2 });

    assert.match(html, /class="trigger-icon on shared"/);
    assert.match(html, /title="Trigger: PR assigned\. 2 other flows use it: an event starts a paid run in each"/);
  });
});
