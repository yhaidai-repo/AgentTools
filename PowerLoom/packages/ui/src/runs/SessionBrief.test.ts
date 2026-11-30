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
    fullAsk: "Execute plan 02 of phase 01 and commit each task.",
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

  it("says the model was not recorded for an older trace, and that the cost share needs it", () => {
    const html = briefOf(subAgent({ ask: null, model: null, modelLabel: null, costShare: null }));

    assert.doesNotMatch(html, /Asked/);
    assert.match(html, /<dt>Model<\/dt><dd>not recorded<\/dd>/);
    assert.match(html, /<dt>Cost<\/dt><dd>included in this run&#x27;s cost; its share needs the model, which the trace did not record<\/dd>/);
  });

  it("calls the cost part of the run's when the model is known but the run's cost is not", () => {
    assert.match(briefOf(subAgent({ costShare: null })), /<dt>Cost<\/dt><dd>included in this run&#x27;s cost<\/dd>/);
  });

  it("falls back to the recorded model id when the page did not label it", () => {
    assert.match(briefOf(subAgent({ modelLabel: null })), /<span class="mono">claude-sonnet-5-5<\/span>/);
  });

  it("shows the readable text of a tagged prompt and keeps the whole prompt behind a Show full prompt fold", () => {
    const fullAsk = "<objective>\nExecute plan 02.\n</objective>\n<context>Phase 01</context>";
    const html = briefOf(subAgent({ ask: "Execute plan 02. Phase 01", fullAsk }));

    assert.match(html, /<span class="session-ask">Execute plan 02\. Phase 01<\/span>/);
    assert.match(html, /<details class="session-ask-full"><summary>Show full prompt<\/summary><pre class="run-input">&lt;objective&gt;\nExecute plan 02\./);
    assert.doesNotMatch(html, /<details[^>]*\sopen/);
  });

  it("offers no fold when the prompt is already all of what shows", () => {
    assert.doesNotMatch(briefOf(subAgent()), /Show full prompt/);
  });

  it("shows a prompt with markup as text", () => {
    const html = briefOf(subAgent({ ask: '<img src=x onerror="alert(1)">' }));

    assert.doesNotMatch(html, /<img/);
    assert.match(html, /&lt;img src=x/);
  });
});
