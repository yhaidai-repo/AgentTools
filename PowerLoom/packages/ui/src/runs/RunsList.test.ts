import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { RunListRow } from "@powerloom/core";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { RunsListChange } from "../models/RunsListChange";
import { RunsList } from "./RunsList";

const HREFS = { run: (id: number) => `/runs/${id}`, task: () => "/tasks/XT-1", pbi: () => "/pbis/1" };

function rowOf(id: number, outcome: string): RunListRow {
  const run = { id, stage: "research", model: null, promptVersion: "v1", outcome, startedAt: new Date(), pbiId: null, continuesRunId: null, error: null };

  return { run, task: null, usage: null } as unknown as RunListRow;
}

function hrefOf(change: RunsListChange): string {
  return `/list?outcome=${change.outcome}&page=${change.page ?? ""}&size=${change.size ?? ""}`;
}

function render(rows: RunListRow[], outcome: string, paging: { page?: string; size?: string } = {}): string {
  const rerunSelected = async () => ({ ok: true, message: "" });

  return renderToStaticMarkup(createElement(RunsList, { rows, outcome, paging, shares: new Map(), palette: [], hrefs: HREFS as never, rerunSelected, hrefOf }));
}

function manyRuns(count: number): RunListRow[] {
  return Array.from({ length: count }, (_, index) => rowOf(index + 1, "success"));
}

describe("RunsList", () => {
  it("lists only the runs of the chosen outcome, while the pills still count every run", () => {
    const html = render([rowOf(1, "success"), rowOf(2, "error")], "failed");

    assert.match(html, /RUN-2/);
    assert.doesNotMatch(html, /RUN-1</);
    assert.match(html, /All <b>2<\/b>/);
  });

  it("says no runs match when the outcome leaves none", () => {
    assert.match(render([rowOf(1, "success")], "running"), /No runs match in this period\./);
  });

  it("pages past the first size and keeps the outcome in the pager's links", () => {
    const html = render(manyRuns(30), "", { page: "2" });

    assert.match(html, /RUN-26/);
    assert.doesNotMatch(html, /RUN-25</);
    assert.match(html, /\/list\?outcome=&amp;page=1&amp;size=25/);
  });
});
