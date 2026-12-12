import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { mentionHrefs } from "@/lib/mentionHrefs";
import type { RunView } from "@/lib/views";
import { ExecutionReplies } from "./ExecutionReplies";

Object.assign(globalThis, { React });

const session = (changes: Partial<RunView> = {}): RunView => ({ runId: 9, parentRunId: 3, askedByRunId: 3, isLiveSession: true, agent: "coordinator", taskId: "T-1", taskTitle: "Check", nodeId: null, outcome: "success", error: null, resultStatus: null, resultBody: "Planned in PBI-42:plan and PBI-7.", resultItemsBody: null, outputs: [], estimate: null, startedAt: "2026-11-18T08:00:00.000Z", endedAt: null, seconds: 5, taskUrl: "/tasks/T-1", runUrl: "/runs/9", ...changes });
const agents = { labels: new Map([["coordinator", "Coordinator"]]), colors: [] };
const html = (sessions: RunView[], webBase = "http://127.0.0.1:3100") => renderToStaticMarkup(createElement(ExecutionReplies, { sessions, agents, hrefs: mentionHrefs(webBase) }));

describe("ExecutionReplies", () => {
  it("shows nothing without a session", () => {
    assert.equal(html([]), "");
  });

  it("names the agent, links its run and links the PBI mentions of the reply the way the server pages do", () => {
    const shown = html([session()]);

    assert.match(shown, /<strong>Coordinator<\/strong><a href="\/runs\/9">Open run<\/a>/);
    assert.match(shown, /href="http:\/\/127\.0\.0\.1:3100\/results\/plan\/PBI-42"/);
    assert.match(shown, /href="\/pbis\/7"/);
  });

  it("leaves the text out of a session whose reply was not read", () => {
    assert.doesNotMatch(html([session({ resultBody: undefined })]), /markdown/);
  });
});
