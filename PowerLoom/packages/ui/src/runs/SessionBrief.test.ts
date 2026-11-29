import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { RunSession } from "@powerloom/core/src/models/RunSession";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SessionBrief } from "./SessionBrief";

function subAgent(overrides: Partial<RunSession> = {}): RunSession {
  return {
    id: "call-1",
    parentId: "main",
    callId: "call-1",
    kind: "subagent",
    name: "gsd-executor",
    description: "Execute plan 02",
    ask: "Execute plan 02 of phase 01 and commit each task.",
    model: "claude-sonnet-5-5",
    modelLabel: "Claude Sonnet 5.5",
    costShare: { usd: 11.724, ofRunUsd: 42.74 },
    background: false,
    depth: 1,
    startedAt: new Date("2026-11-25T07:23:17Z"),
    endedAt: null,
    status: "running",
    summary: null,
    usage: { totalTokens: null, toolUses: null, durationMs: null },
    eventCount: 3,
    ...overrides,
  };
}

function briefOf(session: RunSession): string {
  return renderToStaticMarkup(createElement(SessionBrief, { session }));
}

describe("SessionBrief", () => {
  it("shows what the sub-agent was asked, its model, its start, and that its cost is part of the run's", () => {
    const html = briefOf(subAgent());

    assert.match(html, /<dt>Asked<\/dt><dd><span class="session-ask">Execute plan 02 of phase 01 and commit each task\.<\/span>/);
    assert.match(html, /<dt>Model<\/dt><dd><span class="mono">Claude Sonnet 5\.5<\/span>/);
    assert.match(html, /<dt>Started<\/dt><dd><time/);
    assert.match(html, /<dt>Cost<\/dt><dd>≈ \$11\.72 of this run&#x27;s \$42\.74 \(share by tokens\)<\/dd>/);
  });

  it("names only what the trace told: no ask or model for an older trace, and its cost only as part of the run's", () => {
    const html = briefOf(subAgent({ ask: null, model: null, modelLabel: null, costShare: null }));

    assert.doesNotMatch(html, /Asked|Model/);
    assert.match(html, /<dt>Cost<\/dt><dd>included in this run&#x27;s cost<\/dd>/);
  });

  it("falls back to the recorded model id when the page did not label it", () => {
    assert.match(briefOf(subAgent({ modelLabel: null })), /<span class="mono">claude-sonnet-5-5<\/span>/);
  });

  it("shows a prompt with markup as text", () => {
    const html = briefOf(subAgent({ ask: '<img src=x onerror="alert(1)">' }));

    assert.doesNotMatch(html, /<img/);
    assert.match(html, /&lt;img src=x/);
  });
});
