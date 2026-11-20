import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ExecutionBlock } from "@/models/ExecutionBlock";
import { ExecutionBlockView } from "./ExecutionBlockView";

Object.assign(globalThis, { React });

const STARTED = "2026-11-10T08:00:00.000Z";
const LAST_CHANGE = "2026-11-15T09:30:00.000Z";

function block(): ExecutionBlock {
  return { id: "FX-1", flowName: "Flow", status: "running", waitsOnYou: false, badge: { tone: "running", label: "running" }, target: { kind: "task", label: "RT-9", url: "/tasks/RT-9" }, targetTitle: "Research it", targetDeleted: false, startedAt: STARTED, lastChangeAt: LAST_CHANGE, steps: [], progress: { done: 0, total: 0 } };
}

describe("ExecutionBlockView", () => {
  it("shows the time the list is sorted by: the last change, not the start", () => {
    const html = renderToStaticMarkup(createElement(ExecutionBlockView, { block: block(), defaultOpen: false }));

    assert.match(html, new RegExp(`dateTime="${LAST_CHANGE}"`));
    assert.doesNotMatch(html, new RegExp(STARTED));
  });
});
