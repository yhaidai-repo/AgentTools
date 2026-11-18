import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ExecutionRow } from "@/models/ExecutionRow";
import { ExecutionRowView } from "./ExecutionRowView";

Object.assign(globalThis, { React });

const row = (changes: Partial<ExecutionRow> = {}): ExecutionRow => ({ id: "FX-7", flowName: "Review a PR", status: "running", badge: { tone: "running", label: "running" }, target: { kind: "task", label: "T-1", url: "/tasks/T-1" }, targetTitle: "Check the invoice", targetDeleted: false, startedAt: "2026-11-18T08:00:00.000Z", ...changes });
const html = (changes?: Partial<ExecutionRow>) => renderToStaticMarkup(createElement(ExecutionRowView, { row: row(changes), agentLabels: [["research", "Research"]], agentColors: [] }));

describe("ExecutionRowView", () => {
  it("is one line that unfolds the scheme, closed at first, with the flow, the title before the small id, and the status in words", () => {
    const shown = html();

    assert.match(shown, /<button type="button" class="execution-row" aria-expanded="false"/);
    assert.doesNotMatch(shown, /execution-row-panel/);
    assert.match(shown, /Review a PR/);
    assert.match(shown, /Check the invoice <small class="execution-row-id">FX-7<\/small>/);
    assert.match(shown, /badge running">running</);
  });

  it("shows the pill it is given, a blocked one included", () => {
    assert.match(html({ badge: { tone: "waits", label: "waits for you" } }), /badge waits">waits for you</);
    assert.match(html({ badge: { tone: "blocked", label: "blocked", title: "needs the plan" } }), /badge blocked" title="needs the plan">blocked</);
  });

  it("names a finished execution by its status", () => {
    assert.match(html({ status: "failed", badge: { tone: "failed", label: "failed" } }), /badge failed">failed</);
  });

  it("falls back to the target's id without a title, and marks a deleted task", () => {
    assert.match(html({ targetTitle: null }), />T-1 <small/);
    assert.match(html({ targetDeleted: true }), />T-1 \(deleted\) <small/);
  });
});
