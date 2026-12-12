import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { RunsListRow } from "@powerloom/core";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { RunsTable } from "./RunsTable";

const HREFS = { run: (id: number) => `/runs/${id}`, task: () => "/tasks/XT-1", pbi: () => "/pbis/1" };

function rowOf(model: string | null): RunsListRow {
  const run = { id: 7, stage: "research", model, promptVersion: "v1", outcome: "success", startedAt: new Date(), pbiId: null, continuesRunId: null, error: null };

  return { run, task: null, usage: null } as unknown as RunsListRow;
}

function render(model: string | null): string {
  return renderToStaticMarkup(createElement(RunsTable, { rows: [rowOf(model)], shares: new Map(), palette: [], hrefs: HREFS as never }));
}

describe("RunsTable", () => {
  it("shows the model the run recorded by the catalog's label, so a task's own model reads as it was chosen", () => {
    assert.match(render("gpt-6.1-sol"), /GPT-6\.1 Sol \(Codex\) · v1/);
  });

  it("shows the recorded id of a model the catalog doesn't list, and no model for a run without one", () => {
    assert.match(render("claude-old-1"), /claude-old-1 · v1/);
    assert.doesNotMatch(render(null), /· v1/);
  });
});
