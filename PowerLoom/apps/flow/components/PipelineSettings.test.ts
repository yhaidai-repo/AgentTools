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
  it("offers None and the five triggers by plain names, and Ask or Auto", () => {
    const html = render({});

    assert.match(html, /aria-label="Trigger"/);
    assert.match(html, /<option value="" selected="">Trigger: none<\/option>/);
    for (const label of ["New bug", "New PBI", "New ADO task", "PR assigned", "New PR comment"]) assert.match(html, new RegExp(`>${label}</option>`));
    assert.match(html, /aria-label="Approval"/);
    assert.match(html, /<option value="ask" selected="">Approval: Ask<\/option>/);
    assert.match(html, /<option value="auto">Approval: Auto<\/option>/);
  });

  it("shows the chosen trigger and approval", () => {
    const html = render({ settings: { trigger: "ado.newBug", approval: "auto" } });

    assert.match(html, /<option value="ado.newBug" selected="">New bug<\/option>/);
    assert.match(html, /<option value="auto" selected="">Approval: Auto<\/option>/);
  });

  it("notes that every flow sharing the trigger starts a paid run, and only then", () => {
    assert.doesNotMatch(render({ sharedTrigger: 0 }), /paid run/);
    assert.match(render({ settings: { trigger: "pr.assigned", approval: "ask" }, sharedTrigger: 2 }), /2 other flows use it: an event starts a paid run in each/);
  });
});
