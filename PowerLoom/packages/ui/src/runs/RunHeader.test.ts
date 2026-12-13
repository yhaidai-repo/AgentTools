import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentRunRow } from "@powerloom/core";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { RunHeader } from "./RunHeader";

const HREFS = { run: (id: number) => `/runs/${id}`, task: () => "/tasks/XT-1", pbi: () => "/pbis/1" };
const MINUTE_MS = 60_000;

function render(): string {
  const startedAt = new Date("2026-12-01T08:00:00Z");
  const run = { id: 7, stage: "research", model: null, promptVersion: null, outcome: "success", startedAt, endedAt: new Date(startedAt.getTime() + 133 * MINUTE_MS), pbiId: null, parentRunId: null, continuesRunId: null, error: null } as unknown as AgentRunRow;
  const usage = { turns: 3, costUsd: 1, accountingComplete: true, inputTokens: 1, outputTokens: 1, cacheReadTokens: 0, cacheWriteTokens: 0, providerCostUsd: null, durationMs: 45 * MINUTE_MS } as never;
  const turns = { maxTurns: null, subAgentMaxTurns: null, subAgentTurns: 0, subAgents: 0 };

  return renderToStaticMarkup(createElement(RunHeader, { run, task: null, usage, turns, palette: [], crumbs: [], hrefs: HREFS, conversation: null, rerun: null }));
}

describe("RunHeader", () => {
  it("shows the run's own clock as its Agent time and in its Running step, and the provider's time only on hover", () => {
    const html = render();

    assert.match(html, /Agent time<\/div><div class="hero-stat-value">2h 13m</);
    assert.match(html, /The provider reported 45m 0s of working time\./);
    assert.doesNotMatch(html, />45m 0s</);
    assert.equal(html.split("2h 13m").length - 1, 2);
  });
});
