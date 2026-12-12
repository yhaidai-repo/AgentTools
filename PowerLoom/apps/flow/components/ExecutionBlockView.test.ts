import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderWithRouter } from "./renderWithRouter";
import type { ExecutionBlock } from "@/models/ExecutionBlock";
import { ExecutionBlockView } from "./ExecutionBlockView";

Object.assign(globalThis, { React });

const STARTED = "2026-11-10T08:00:00.000Z";
const LAST_CHANGE = "2026-11-15T09:30:00.000Z";

function block(changes: Partial<ExecutionBlock> = {}): ExecutionBlock {
  return { ...base(), ...changes };
}

function base(): ExecutionBlock {
  return { id: "FX-1", flowName: "Flow", pbiId: null, status: "running", waitsOnYou: false, badge: { tone: "running", label: "running" }, target: { kind: "task", label: "RT-9", url: "/tasks/RT-9" }, targetTitle: "Research it", targetDeleted: false, startedOverAs: null, startedAt: STARTED, lastChangeAt: LAST_CHANGE, waitingFor: [], offersContinue: false, steps: [], progress: { done: 0, total: 0 } };
}

describe("ExecutionBlockView", () => {
  it("shows the time the list is sorted by: the last change, not the start", () => {
    const html = renderWithRouter(createElement(ExecutionBlockView, { block: block(), defaultOpen: false, agentLabels: [] }));

    assert.match(html, new RegExp(`dateTime="${LAST_CHANGE}"`));
    assert.doesNotMatch(html, new RegExp(STARTED));
  });

  it("offers Stop while it runs and Resume only when the block says Continue is offered", () => {
    const actions = (changes: Partial<ExecutionBlock>) => renderWithRouter(createElement(ExecutionBlockView, { block: block(changes), defaultOpen: false, agentLabels: [] })).match(/<span class="grid-actions">.*?[<][/]span>/)?.[0] ?? "";

    assert.match(actions({}), />Stop[<][/]button>/);
    assert.doesNotMatch(actions({}), />Resume[<][/]button>/);
    assert.match(actions({ offersContinue: true }), />Resume[<][/]button>.*>Stop[<][/]button>/);
    assert.match(actions({ status: "cancelled", offersContinue: true }), />Resume[<][/]button>/);
    assert.match(actions({ status: "failed", offersContinue: true }), />Resume[<][/]button>/);
    assert.equal(actions({ status: "done" }), "");
    assert.equal(actions({ status: "cancelled", startedOverAs: "FX-2" }), "");
  });
});
