import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ReactFlowProvider } from "@xyflow/react";
import { loopFactsOf } from "@/lib/loopFacts";
import type { ExecutionView } from "@/lib/views";
import type { ExecutionActions } from "@/models/ExecutionActions";
import type { FlowExecutionList } from "@/models/FlowExecutionList";
import type { LoopChip } from "@/models/LoopChip";
import { CardHeader } from "./ExecutionCard";
import { LoopChipBox, LoopChipView } from "./LoopChips";
import { LoopFacts } from "./LoopFacts";

Object.assign(globalThis, { React });

const rounds = (round: number, stopReason: "exited" | "limit-reached" | null) => [{ entry: "develop", nodes: ["develop", "review"], closingEdge: "e2", round, max: 3, stopReason }];
const facts = (round: number, stopReason: "exited" | "limit-reached" | null) => loopFactsOf(rounds(round, stopReason), (nodeId) => nodeId);

describe("LoopFacts", () => {
  it("shows the round of a running loop", () => {
    const html = renderToStaticMarkup(createElement(LoopFacts, { facts: facts(2, null) }));

    assert.match(html, /round 2 of 3/);
    assert.doesNotMatch(html, /limit|exited/);
  });

  it("adds the stop reason once the loop ended", () => {
    assert.match(renderToStaticMarkup(createElement(LoopFacts, { facts: facts(3, "limit-reached") })), /round 3 of 3.*loop limit reached/);
    assert.match(renderToStaticMarkup(createElement(LoopFacts, { facts: facts(1, "exited") })), /round 1 of 3.*exited/);
  });

  it("shows nothing for an execution without loops", () => {
    assert.equal(renderToStaticMarkup(createElement(LoopFacts, { facts: [] })), "");
  });
});

describe("an execution card's header", () => {
  const view = (loops: ReturnType<typeof rounds>): ExecutionView => ({ id: "FX-3", flowId: "f", flowName: "Flow", flowVersion: 1, status: "running", error: null, startedAt: "2026-11-11T08:00:00Z", finishedAt: null, target: { kind: "pbi", label: "PBI-7", url: "" }, definition: { nodes: [{ id: "develop", type: "agent", agent: "dev", kind: "k", title: "t", position: { x: 0, y: 0 } }], edges: [] }, steps: [], loops, runs: [], progress: { done: 0, total: 0 }, startedBy: null, startedOverAs: null, bugs: [], attention: { runInProgress: false, startable: false, waitingForItemId: null, heldReasons: [] } });
  const list = { flowId: "f", flowName: "Flow", executions: [] } as unknown as FlowExecutionList;
  const actions: ExecutionActions = { busy: false, problem: null, rerun: async () => undefined, startOver: async () => undefined, cancel: async () => undefined };
  const header = (loops: ReturnType<typeof rounds>) => renderToStaticMarkup(createElement(CardHeader, { list, view: view(loops), actions, agents: { labels: new Map([["dev", "Developer"]]), colors: [] } }));

  it("says the round of the loop and why it ended in the facts line", () => {
    assert.match(header(rounds(2, null)), /round 2 of 3/);
    assert.match(header(rounds(3, "limit-reached")), /round 3 of 3.*loop limit reached/);
  });

  it("says nothing of loops for an execution without any, or before the loop's first task", () => {
    assert.doesNotMatch(header([]), /round \d/);
    assert.doesNotMatch(header(rounds(0, null)), /round \d/);
  });
});

describe("the loop chip", () => {
  const chip: LoopChip = { edgeId: "FL-1/e2", pipelineId: "FL-1", max: 4, x: 120, y: 60, cards: ["Developer (develop)", "Reviewer (code-review)"], dimmed: false };
  const box = (text: string, extra: Partial<LoopChip> = {}) => renderToStaticMarkup(createElement(LoopChipBox, { chip: { ...chip, ...extra }, text, onChange: () => undefined, onFocus: () => undefined, onKeyDown: () => undefined, onBlur: () => undefined }));

  it("is a shared chip with a number field holding the loop's maximum, placed where the chip says", () => {
    const html = renderToStaticMarkup(createElement(ReactFlowProvider, null, createElement(LoopChipView, { chip })));

    assert.match(html, /class="chip loop-chip nodrag nopan"/);
    assert.match(html, /left:120px;top:60px/);
    assert.match(html, /<input[^>]*type="number"[^>]*min="1"[^>]*max="20"[^>]*value="4"/);
  });

  it("names the loop's cards in the field's label", () => {
    assert.match(box("4"), /aria-label="Maximum passes through the loop Developer \(develop\) → Reviewer \(code-review\)"/);
    assert.match(box("4", { cards: [] }), /aria-label="Maximum passes through the loop"/);
  });

  it("marks an empty field, 0 and a number over 20 as invalid, and a valid number not", () => {
    for (const text of ["", "0", "21"]) {
      const html = box(text);

      assert.match(html, /class="chip loop-chip nodrag nopan invalid"/, text);
      assert.match(html, /aria-invalid="true"/, text);
    }

    assert.match(box("3"), /aria-invalid="false"/);
    assert.doesNotMatch(box("3"), /invalid"/);
  });

  it("is dimmed with its pipeline", () => {
    assert.match(box("4", { dimmed: true }), /class="chip loop-chip nodrag nopan dimmed"/);
  });
});
