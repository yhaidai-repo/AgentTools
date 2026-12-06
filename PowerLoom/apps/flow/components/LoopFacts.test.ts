import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ReactFlowProvider } from "@xyflow/react";
import { loopFactsOf } from "@/lib/loopFacts";
import type { LoopChip } from "@/models/LoopChip";
import { LoopChipBox, LoopChipView, ReadOnlyLoopChip } from "./LoopChips";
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

describe("the loop chip", () => {
  const chip: LoopChip = { edgeId: "FL-1/e2", pipelineId: "FL-1", max: 4, x: 120, y: 60, cards: ["Developer (develop)", "Reviewer (code-review)"], note: null, dimmed: false };
  const box = (text: string, extra: Partial<LoopChip> = {}) => renderToStaticMarkup(createElement(LoopChipBox, { chip: { ...chip, ...extra }, text, onChange: () => undefined, onFocus: () => undefined, onKeyDown: () => undefined, onBlur: () => undefined }));

  it("is a shared chip with a number field holding the loop's maximum, placed where the chip says", () => {
    const html = renderToStaticMarkup(createElement(ReactFlowProvider, null, createElement(LoopChipView, { chip })));

    assert.match(html, /class="chip loop-chip nodrag nopan"/);
    assert.match(html, /left:120px;top:60px/);
    assert.match(html, /<input[^>]*type="number"[^>]*min="1"[^>]*max="20"[^>]*value="4"/);
  });

  it("is a read-only chip with its words and no field", () => {
    const html = renderToStaticMarkup(createElement(ReadOnlyLoopChip, { chip, note: { text: "Coordinator decides", title: "Why" } }));

    assert.match(html, /class="chip loop-chip read-only nodrag nopan"/);
    assert.match(html, /title="Why"/);
    assert.match(html, /Coordinator decides/);
    assert.doesNotMatch(html, /<input/);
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
