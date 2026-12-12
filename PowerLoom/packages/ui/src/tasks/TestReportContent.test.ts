import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ItemDetail } from "@powerloom/core/src/models/ItemDetail";
import type { TestReport } from "@powerloom/core/src/models/autotest/TestReport";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { TaskHrefs } from "../models/TaskHrefs";
import { ItemContent } from "./ItemContent";

const FLOW_HREFS = { run: (id: number) => `/runs/${id}`, task: () => "/tasks/XT-1", pbi: () => "/pbis/1" } as unknown as TaskHrefs;

const REPORT: TestReport = {
  goal: "Prove the login",
  status: "complete",
  summary: "Ran both cases.",
  analysis: [],
  cases: [],
  services: [],
  results: [
    { case: "Export", criterion: "AC 2", verdict: "pass", observed: "ok", artifacts: ["/recordings/powerloom-run-8238/login/video-1.webm", "/recordings/powerloom-run-8238/login/shots/after.png"], bug: null },
    { case: "Login", criterion: "AC 1", verdict: "pass", observed: "kept", artifacts: ["/recordings/powerloom-run-8100/login/video-1.webm"], bug: null },
  ],
  adoEdits: [],
  nextReason: "Done.",
};

function reportItem(data: Record<string, unknown>, body: string | null): ItemDetail["item"] {
  return { id: "TR-39657-005", kind: "test-report", body, status: "final", createdByRun: 8238, data } as unknown as ItemDetail["item"];
}

function render(item: ItemDetail["item"]): string {
  return renderToStaticMarkup(createElement(ItemContent, { item, hrefs: FLOW_HREFS }));
}

describe("ItemContent of a test report", () => {
  it("links the recordings of a report that has its data: a video link and a screenshot thumbnail", () => {
    const html = render(reportItem({ report: REPORT, next: { taskIds: [] } }, "The stored body."));

    assert.match(html, /<a href="\/runs\/8238\/recordings\/login\/video-1\.webm">video-1\.webm<\/a>/);
    assert.match(html, /<img src="\/runs\/8238\/recordings\/login\/shots\/after\.png" alt="shots\/after\.png"/);
    assert.doesNotMatch(html, /The stored body/);
  });

  it("starts the cell of a case kept from an earlier run with that run", () => {
    const html = render(reportItem({ report: REPORT }, null));

    assert.match(html, /<a href="\/runs\/8100#recordings">RUN-8100<\/a>: <a href="\/runs\/8100\/recordings\/login\/video-1\.webm">video-1\.webm<\/a>/);
  });

  it("shows the body of a report without its data", () => {
    const html = render(reportItem({}, "**Goal:** old report"));

    assert.match(html, /<strong>Goal:<\/strong> old report/);
  });

  it("shows a dash for a report without data and without a body", () => {
    assert.match(render(reportItem({}, null)), /<p class="muted">–<\/p>/);
  });
});
