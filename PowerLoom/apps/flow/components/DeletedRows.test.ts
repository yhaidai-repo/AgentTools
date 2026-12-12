import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { renderWithRouter } from "./renderWithRouter";
import type { AgentBlockStep } from "@/models/AgentBlockStep";
import type { ExecutionBlock } from "@/models/ExecutionBlock";
import { AgentStepRow } from "./AgentStepRow";
import { ExecutionBlockView } from "./ExecutionBlockView";

Object.assign(globalThis, { React });

function step(isTaskDeleted: boolean): AgentBlockStep {
  return { type: "agent", key: "n1", number: 1, taskId: "DT-1", taskTitle: "Build it", isTaskDeleted, agentLabel: "Builder", color: "#fff", status: "cancelled", bucket: "cancelled", runs: [], updatedAt: null, heldReasons: [] };
}

function block(targetDeleted: boolean): ExecutionBlock {
  return { id: "FX-1", flowName: "Flow", pbiId: null, status: "cancelled", waitsOnYou: false, badge: { tone: "cancelled", label: "cancelled" }, target: { kind: "task", label: "RT-9", url: "/tasks/RT-9" }, targetTitle: targetDeleted ? null : "Research it", targetDeleted, startedOverAs: null, startedAt: "2026-11-17T00:00:00Z", lastChangeAt: "", waitingFor: [], offersContinue: false, steps: [], progress: { done: 0, total: 0 } };
}

describe("a deleted task on the Tasks page", () => {
  it("is a step row with its id as plain text and the word deleted, no link to it", () => {
    const html = renderToStaticMarkup(createElement(AgentStepRow, { step: step(true) }));

    assert.doesNotMatch(html, /href="[^"]*DT-1"/);
    assert.match(html, /DT-1<\/span><span class="step-ask">deleted</);
  });

  it("links a step's task while it exists", () => {
    assert.match(renderToStaticMarkup(createElement(AgentStepRow, { step: step(false) })), /href="[^"]*DT-1"/);
  });

  it("leads a block with the target's id and deleted, not its link", () => {
    const html = renderWithRouter(createElement(ExecutionBlockView, { block: block(true), defaultOpen: false, agentLabels: [] }));

    assert.match(html, /RT-9 \(deleted\)/);
    assert.doesNotMatch(html, /href="\/tasks\/RT-9"/);
  });
});
