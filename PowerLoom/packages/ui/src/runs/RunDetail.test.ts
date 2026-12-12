import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { RunPageData, RunRecording } from "@powerloom/core";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { RunDetail } from "./RunDetail";

const router = { push: () => undefined, replace: () => undefined, refresh: () => undefined, back: () => undefined, forward: () => undefined, prefetch: () => undefined };
const HREFS = { run: (id: number) => `/runs/${id}`, task: () => "/tasks/XT-1", pbi: () => "/pbis/1" };
const RECORDINGS: RunRecording[] = [{ caseName: "login", file: "video-1.webm", kind: "video", bytes: 10 }, { caseName: "login", file: "shots/after.png", kind: "image", bytes: 4 }];

const DATA = {
  run: { id: 8238, stage: "autotest", outcome: "failed", error: "The run failed", input: "Test it", outputs: [], continuesRunId: null, startedAt: new Date("2026-12-12T10:00:00Z"), endedAt: new Date("2026-12-12T10:05:00Z") },
  task: null,
  usage: undefined,
  trace: [],
  totalEvents: 0,
  turnLimits: { used: 0, limit: null },
  sessions: { sessions: [], events: {} },
  conversation: null,
  outputs: { pbi: null, refinementVersion: null, items: [], notes: [], recordingFiles: 2 },
  captures: [],
  reports: [],
  agentSessions: [],
  coordination: null,
} as unknown as RunPageData;

function render(recordings: RunRecording[]): string {
  const props = { data: DATA, palette: [], crumbs: [], hrefs: HREFS, rerun: null, loadRunEvents: async () => [], recordings };

  return renderToStaticMarkup(createElement(AppRouterContext.Provider, { value: router as never }, createElement(RunDetail, props)));
}

describe("RunDetail's panel order", () => {
  it("shows the recordings right after the end panel and above the outputs", () => {
    const html = render(RECORDINGS);
    const order = ["run-end-panel", 'id="recordings"', "Outputs"].map((text) => html.indexOf(text));

    assert.ok(order.every((position) => position >= 0));
    assert.deepEqual(order, [...order].sort((a, b) => a - b));
  });

  it("serves each recording at the run's own address", () => {
    const html = render(RECORDINGS);

    assert.match(html, /src="\/runs\/8238\/recordings\/login\/video-1\.webm"/);
    assert.match(html, /href="\/runs\/8238\/recordings\/login\/shots\/after\.png"/);
  });

  it("shows no recordings panel for a run that has none", () => {
    assert.doesNotMatch(render([]), /id="recordings"/);
  });
});
