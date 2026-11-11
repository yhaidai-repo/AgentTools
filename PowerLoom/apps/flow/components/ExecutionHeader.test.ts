import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ExecutionView } from "@/lib/views";
import type { ExecutionActions } from "@/models/ExecutionActions";
import { CardMenu } from "./CardMenu";
import { ExecutionHeader } from "./ExecutionHeader";

Object.assign(globalThis, { React });

const execution = (status: ExecutionView["status"], extra: Partial<ExecutionView> = {}): ExecutionView => ({ id: "FX-3", flowId: "f", flowName: "Flow", flowVersion: 1, status, error: null, startedAt: "2026-11-11T08:00:00Z", finishedAt: null, target: { kind: "pbi", label: "PBI-7", url: "", external: true }, definition: { nodes: [], edges: [] }, steps: [], runs: [], progress: { done: 0, total: 0 }, startedBy: "Start over of FX-1", startedOverAs: null, bugs: [], ...extra });
const actions: ExecutionActions = { busy: false, problem: null, rerun: async () => undefined, startOver: async () => undefined };

function header(view: ExecutionView, options: { busy?: boolean; isCancelling?: boolean } = {}): string {
  return renderToStaticMarkup(createElement(ExecutionHeader, { execution: view, busy: options.busy ?? false, isCancelling: options.isCancelling ?? false, onCancel: () => undefined, actions }));
}

// The actions' state rule is the page's own (actionsOffered): the header is given the execution, not what to show.
describe("the execution page's actions", () => {
  it("offers Re-run and Start over on a failed, cancelled or done execution, and Cancel only while it runs", () => {
    for (const status of ["failed", "cancelled", "done"] as const) {
      const html = header(execution(status));

      assert.match(html, />Re-run</, status);
      assert.match(html, />Start over</, status);
      assert.doesNotMatch(html, />Cancel</, status);
    }
  });

  it("offers Start over and Cancel but not Re-run while it runs", () => {
    const html = header(execution("running"));

    assert.doesNotMatch(html, />Re-run</);
    assert.match(html, />Start over</);
    assert.match(html, />Cancel</);
  });

  it("offers neither once it was started over, in any state, and says where it went", () => {
    for (const status of ["failed", "cancelled", "done", "running"] as const) {
      const html = header(execution(status, { startedOverAs: "FX-4" }));

      assert.doesNotMatch(html, />Re-run</, status);
      assert.doesNotMatch(html, />Start over</, status);
      assert.match(html, /Started over as <a [^>]*>FX-4<\/a>/, status);
    }
  });

  it("disables the actions while one is under way and reads Cancelling only for a cancel", () => {
    const acting = header(execution("running"), { busy: true });
    const cancelling = header(execution("running"), { busy: true, isCancelling: true });

    assert.equal(acting.match(/<button[^>]*disabled=""[^>]*>(Start over|Cancel)</g)?.length, 2);
    assert.match(acting, />Cancel</);
    assert.doesNotMatch(acting, /Cancelling/);
    assert.match(cancelling, /Cancelling…/);
  });

  it("shows where the execution came from", () => {
    assert.match(header(execution("done")), /Started by: Start over of <a [^>]*>FX-1<\/a>/);
  });
});

describe("a card's menu", () => {
  const menu = (view: ExecutionView) => renderToStaticMarkup(createElement(CardMenu, { view, actions }));

  it("is there for every execution that can be re-run or started over, and not for one that was started over", () => {
    for (const status of ["failed", "cancelled", "done", "running"] as const) {
      assert.match(menu(execution(status)), /aria-label="Execution actions"/, status);
      assert.equal(menu(execution(status, { startedOverAs: "FX-4" })), "", status);
    }
  });
});
