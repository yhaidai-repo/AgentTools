import assert from "node:assert/strict";
import { it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TimeSeries } from "../components/charts/TimeSeries";
import { PerformanceCharts } from "../app/dashboard/application/PerformanceCharts";
import type { PerformanceHistory } from "./applicationPerformance";

const KEEP = { tab: "application", range: "" };

function render(element: React.ReactElement): string {
  const previous = Reflect.get(globalThis, "React");
  Reflect.set(globalThis, "React", React);
  try { return renderToStaticMarkup(element); }
  finally {
    if (previous === undefined) Reflect.deleteProperty(globalThis, "React");
    else Reflect.set(globalThis, "React", previous);
  }
}

it("draws measured zeros and isolates a missing interval instead of bridging downtime", () => {
  const html = render(createElement(TimeSeries, {
    title: "Requests", color: "cyan", format: String,
    points: [0, 2, null, 3].map((value, index) => ({ at: `2030-01-01T12:${String(index * 5).padStart(2, "0")}:00Z`, value, observedMinutes: value === null ? 0 : 1 })),
  }));
  assert.equal([...html.matchAll(/<polyline /g)].length, 2);
  assert.equal([...html.matchAll(/<circle /g)].length, 3);
  assert.match(html, /12:00 UTC · 0 · 1\/5 minutes observed/);
  assert.match(html, /12:15 UTC · 3 · 1\/5 minutes observed/);
  assert.doesNotMatch(html, /NaN|Infinity/);
  assert.doesNotThrow(() => render(createElement(TimeSeries, { title: "Empty", color: "cyan", format: String, points: [] })));
});

it("shows separate unavailable and collecting states, then labels all three metrics with their units", () => {
  assert.match(render(createElement(PerformanceCharts, { keep: KEEP, history: null })), /history is unavailable/);
  const history: PerformanceHistory = { from: "2030-01-01T00:00:00Z", to: "2030-01-02T00:00:00Z", intervalSeconds: 300, points: [], service: "api", services: ["api"] };
  assert.match(render(createElement(PerformanceCharts, { keep: KEEP, history })), /Collecting performance data/);
  history.points.push({ at: "2030-01-01T12:00:00Z", requestsPerMinute: 1.5, averageLatencyMs: 25, workingSetBytes: 104857600, observedMinutes: 2, cpuPercent: null, inProgress: null });
  const html = render(createElement(PerformanceCharts, { keep: KEEP, history }));
  assert.match(html, /Requests per minute/);
  assert.match(html, /Average response time/);
  assert.match(html, /Memory use/);
  assert.match(html, /1.5\/min/);
  assert.match(html, /25 ms/);
  assert.match(html, /100 MiB/);
});

it("never says the times are local", () => {
  const history: PerformanceHistory = { from: "2030-01-01T00:00:00Z", to: "2030-01-02T00:00:00Z", intervalSeconds: 300, points: [{ at: "2030-01-01T12:00:00Z", requestsPerMinute: 1.5, averageLatencyMs: 25, workingSetBytes: 104857600, observedMinutes: 2, cpuPercent: null, inProgress: null }], service: "api", services: ["api"] };
  const html = render(createElement(PerformanceCharts, { keep: KEEP, history }));

  assert.doesNotMatch(html, /last observed interval/i);
  assert.match(html, /five-minute intervals\. Gaps mean no observations\./);
  assert.doesNotMatch(html, /local time/);
});

function historyOf(service: string, services: string[], point: Partial<PerformanceHistory["points"][number]>): PerformanceHistory {
  const measured = { at: "2030-01-01T12:00:00Z", requestsPerMinute: 0, averageLatencyMs: null, workingSetBytes: 52428800, observedMinutes: 5, cpuPercent: 12.5, inProgress: null, ...point };

  return { from: "2030-01-01T00:00:00Z", to: "2030-01-03T00:00:00Z", intervalSeconds: 300, points: [measured], service, services };
}

it("switches between the services with data and shows the chosen one's own charts", () => {
  const html = render(createElement(PerformanceCharts, { keep: { tab: "application", range: "7d" }, history: historyOf("agent-runner", ["api", "web", "agent-runner"], { requestsPerMinute: 2, averageLatencyMs: 40, inProgress: 3 }) }));

  assert.match(html, />API</);
  assert.match(html, />Management</);
  assert.match(html, /class="active"[^>]*>agent-runner</);
  assert.doesNotMatch(html, />Flow</);
  assert.match(html, /CPU use/);
  assert.match(html, /12.5 %/);
  assert.match(html, /Runs in progress/);
  assert.match(html, /Last 48 hours/);
  assert.match(html, /href="\/dashboard\?tab=application&amp;range=7d&amp;service=web"/);
});

it("draws only memory, CPU and the count for the sandboxes, and no request charts", () => {
  const html = render(createElement(PerformanceCharts, { keep: KEEP, history: historyOf("sandboxes", ["api", "sandboxes"], { inProgress: 2 }) }));

  assert.doesNotMatch(html, /Requests per minute|Average response time/);
  assert.match(html, /Memory use/);
  assert.match(html, /Sandboxes running/);
});

it("leaves out the switch while only the API has data, and charts with no values", () => {
  const html = render(createElement(PerformanceCharts, { keep: KEEP, history: historyOf("api", ["api"], { requestsPerMinute: 1, averageLatencyMs: 5, cpuPercent: null }) }));

  assert.doesNotMatch(html, /class="seg/);
  assert.doesNotMatch(html, /CPU use|in progress/);
});
