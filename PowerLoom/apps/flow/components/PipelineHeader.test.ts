import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { PipelineActions } from "@/models/PipelineActions";
import type { PipelineView } from "@/models/PipelineView";
import { PipelineHeader } from "./PipelineHeader";

Object.assign(globalThis, { React });

const actions = {} as PipelineActions;

function view(changes: Partial<PipelineView>): PipelineView {
  return { id: "FL-001", name: "F", settings: { trigger: null, approval: "ask", triggerFilter: null, schedule: null }, kind: "fixed", sharedTrigger: 0, saved: true, dirty: false, scheduleProblem: null, triggerUnsaved: false, busy: false, problems: [], collapsed: false, agentCount: 1, runningExecutionId: null, running: null, selected: false, ...changes };
}

const render = (changes: Partial<PipelineView>) => renderToStaticMarkup(createElement(PipelineHeader, { view: view(changes), actions }));

describe("a pipeline header with unsaved changes", () => {
  it("shows the round Save icon as the unsaved mark, with no label", () => {
    const html = render({ dirty: true });

    assert.match(html, /<button[^>]*class="icon-button save nodrag"[^>]*aria-label="Save the changes"/);
    assert.doesNotMatch(html, /Unsaved changes|<span>Save<\/span>/);
  });

  it("shows no Save button for a saved flow", () => {
    const html = render({ dirty: false });

    assert.doesNotMatch(html, /class="icon-button save/);
  });

  it("calls the Save button of a new flow Save, named the new flow", () => {
    assert.match(render({ dirty: true, saved: false }), /aria-label="Save the new flow"/);
  });
});
