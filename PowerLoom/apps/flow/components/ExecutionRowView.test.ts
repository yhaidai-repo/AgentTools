import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderWithRouter } from "./renderWithRouter";
import type { ExecutionRow } from "@/models/ExecutionRow";
import { ExecutionRowView } from "./ExecutionRowView";

Object.assign(globalThis, { React });

const row = (changes: Partial<ExecutionRow> = {}): ExecutionRow => ({ id: "FX-7", flowName: "Review a PR", status: "running", badge: { tone: "running", label: "running" }, target: { kind: "task", label: "T-1", url: "/tasks/T-1" }, pbiId: null, pbiTitle: null, targetTitle: "Check the invoice", targetDeleted: false, startedOverAs: null, startedAt: "2026-11-18T08:00:00.000Z", finishedAt: null, lastActivityAt: "2026-11-18T09:30:00.000Z", group: "running", ...changes });
const html = (changes?: Partial<ExecutionRow>) => renderWithRouter(createElement(ExecutionRowView, { row: row(changes), agentLabels: [["research", "Research"]], agentColors: [], webUrl: "http://127.0.0.1:3100" }));

describe("ExecutionRowView", () => {
  it("is one line that unfolds the scheme, closed at first, with the flow, the title before the small id, and the status in words", () => {
    const shown = html();

    assert.match(shown, /<button type="button" class="execution-row" aria-expanded="false"/);
    assert.doesNotMatch(shown, /execution-row-panel/);
    assert.match(shown, /<span class="execution-row-title">Check the invoice <small class="execution-row-id">FX-7<\/small><\/span><span class="execution-row-flow">Review a PR<\/span>/);
    assert.match(shown, /badge running">running</);
  });

  it("marks the line folded with the Tasks page's ▸", () => {
    assert.match(html(), /<span class="execution-row-chevron" aria-hidden="true">▸<\/span>/);
  });

  it("shows the pill it is given, a blocked one included", () => {
    assert.match(html({ badge: { tone: "waits", label: "waits for you" } }), /badge waits">waits for you</);
    assert.match(html({ badge: { tone: "blocked", label: "blocked", title: "needs the plan" } }), /badge blocked" title="needs the plan">blocked</);
  });

  it("names a finished execution by its status", () => {
    assert.match(html({ status: "failed", badge: { tone: "failed", label: "failed" } }), /badge failed">failed</);
  });

  it("names the PBI and its title before the task when the execution has a PBI, a deleted task's included", () => {
    assert.match(html({ pbiId: 38736, pbiTitle: "Invoice export" }), /<span class="execution-row-title">PBI-38736 · Invoice export <small/);
    assert.match(html({ pbiId: 38736, pbiTitle: "Invoice export", targetDeleted: true }), />PBI-38736 · Invoice export <small/);
  });

  it("falls back to the target's id without a title, and marks a deleted task", () => {
    assert.match(html({ targetTitle: null }), />T-1 \(not found\) <small/);
    assert.match(html({ targetDeleted: true }), />T-1 \(deleted\) <small/);
  });
});

describe("ExecutionRowView, Stop and Resume", () => {
  const actionsOf = (changes?: Partial<ExecutionRow>) => html(changes).match(/<span class="grid-actions">.*?[<][/]span>/)?.[0] ?? "";

  it("offers Stop on a running line, whatever its pill says", () => {
    for (const badge of [{ tone: "running", label: "running" }, { tone: "queued", label: "queued" }, { tone: "waits", label: "waits for you" }, { tone: "blocked", label: "blocked" }, { tone: "stalled", label: "stalled" }]) {
      assert.match(actionsOf({ badge }), />Stop[<][/]button>/, badge.label);
      assert.doesNotMatch(actionsOf({ badge }), /Resume/, badge.label);
    }
  });

  it("offers Resume on a cancelled or failed line, and nothing on a done one or one that was re-run", () => {
    assert.match(actionsOf({ status: "cancelled" }), />Resume[<][/]button>/);
    assert.match(actionsOf({ status: "failed" }), />Resume[<][/]button>/);
    assert.doesNotMatch(actionsOf({ status: "cancelled" }), /Stop/);
    assert.equal(actionsOf({ status: "done" }), "");
    assert.equal(actionsOf({ status: "cancelled", startedOverAs: "FX-9" }), "");
  });

  it("keeps the actions outside the line's button and the page link, so a click neither unfolds the line nor opens the page", () => {
    const shown = html();

    const lineEnd = shown.indexOf("</button>");

    assert.ok(shown.indexOf("grid-actions") > lineEnd);
    assert.ok(shown.indexOf("grid-actions") < shown.indexOf("execution-row-open"));
    assert.equal(shown.slice(0, lineEnd).includes("Stop"), false);
  });
});

describe("ExecutionRowView, the rest of the line", () => {
  it("has a small icon link to the execution page and no repeated words about it", () => {
    const shown = html();

    assert.match(shown, /<a class="execution-row-open" title="Open the execution and its results" aria-label="Open FX-7" href="\/executions\/FX-7">/);
    assert.doesNotMatch(shown, />Open the execution/);
  });

  it("shows when a finished execution ended, else when it started, and dims a finished line", () => {
    const finished = html({ status: "done", badge: { tone: "done", label: "done" }, group: "finished", finishedAt: "2026-11-17T08:00:00.000Z" });

    assert.match(finished, /execution-item finished/);
    assert.match(finished, /dateTime="2026-11-17T08:00:00\.000Z"/);
    assert.match(html(), /dateTime="2026-11-18T09:30:00\.000Z"/);
    assert.match(html({ lastActivityAt: null }), /dateTime="2026-11-18T08:00:00\.000Z"/);
  });
});
