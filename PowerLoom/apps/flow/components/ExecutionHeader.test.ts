import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ExecutionView } from "@/lib/views";
import type { ExecutionActions } from "@/models/ExecutionActions";
import { CardMenu } from "./CardMenu";
import { ExecutionHeader } from "./ExecutionHeader";

Object.assign(globalThis, { React });

const execution = (status: ExecutionView["status"], extra: Partial<ExecutionView> = {}): ExecutionView => ({ id: "FX-3", flowId: "f", flowName: "Flow", flowVersion: 1, status, error: null, startedAt: "2026-11-11T08:00:00Z", finishedAt: null, target: { kind: "pbi", label: "PBI-7", url: "" }, definition: { nodes: [], edges: [] }, steps: [], runs: [], loops: [], progress: { done: 0, total: 0 }, startedBy: "Start over of FX-1", startedOverAs: null, bugs: [], attention: { runInProgress: false, startable: false, waitingForItemId: null, heldReasons: [] }, ...extra });
const actions: ExecutionActions = { busy: false, problem: null, rerun: async () => undefined, startOver: async () => undefined, cancel: async () => undefined };

function header(view: ExecutionView, options: { busy?: boolean; isCancelling?: boolean; labels?: Map<string, string> } = {}): string {
  return renderToStaticMarkup(createElement(ExecutionHeader, { execution: view, labels: options.labels ?? new Map(), busy: options.busy ?? false, isCancelling: options.isCancelling ?? false, onCancel: () => undefined, actions }));
}

// The actions' state rule is the page's own (actionsOffered): the header is given the execution, not what to show.
describe("the execution page's actions", () => {
  it("offers Re-run and Start over on a failed, cancelled or done execution, and Cancel execution only while it runs", () => {
    for (const status of ["failed", "cancelled", "done"] as const) {
      const html = header(execution(status));

      assert.match(html, />Re-run</, status);
      assert.match(html, />Start over</, status);
      assert.doesNotMatch(html, />Cancel execution</, status);
    }
  });

  it("offers Start over and Cancel but not Re-run while it runs", () => {
    const html = header(execution("running"));

    assert.doesNotMatch(html, />Re-run</);
    assert.match(html, />Start over</);
    assert.match(html, />Cancel execution</);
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

    assert.equal(acting.match(/<button[^>]*disabled=""[^>]*>(Start over|Cancel execution)</g)?.length, 2);
    assert.match(acting, />Cancel execution</);
    assert.doesNotMatch(acting, /Cancelling/);
    assert.match(cancelling, /Cancelling…/);
  });

  it("shows where the execution came from", () => {
    assert.match(header(execution("done")), /Started by: Start over of <a [^>]*>FX-1<\/a>/);
  });
});

describe("a card's menu", () => {
  const menu = (view: ExecutionView) => renderToStaticMarkup(createElement(CardMenu, { view, actions }));

  it("is there for every execution that can be re-run, started over or cancelled, and not for a finished one that was started over", () => {
    for (const status of ["failed", "cancelled", "done", "running"] as const) {
      assert.match(menu(execution(status)), /aria-label="Execution actions"/, status);
    }

    for (const status of ["failed", "cancelled", "done"] as const) {
      assert.equal(menu(execution(status, { startedOverAs: "FX-4" })), "", status);
    }

    assert.match(menu(execution("running", { startedOverAs: "FX-4" })), /aria-label="Execution actions"/);
  });
});

describe("the execution page's running strips", () => {
  const run = { runId: 7, agent: "plan", taskId: "XT-1", taskTitle: "Plan", outcome: "running", startedAt: "2026-11-11T08:00:00Z", taskUrl: "/tasks/XT-1", runUrl: "/runs/7" } as ExecutionView["runs"][number];

  it("shows one strip per run in progress, with the agent's label, the task and the run", () => {
    const html = header(execution("running", { runs: [run, { ...run, runId: 8 }] }), { labels: new Map([["plan", "Planner"]]) });

    assert.equal(html.match(/running-strip/g)?.length, 2);
    assert.match(html, /<b>Planner<\/b> is working/);
    assert.match(html, /href="\/runs\/7"/);
  });

  it("shows none while no run is in progress", () => {
    assert.doesNotMatch(header(execution("running", { runs: [{ ...run, outcome: "success" }] })), /running-strip/);
  });

  it("says waits for you instead of running while a person's task is open and no run is in progress", () => {
    const waiting = { runInProgress: false, startable: false, waitingForItemId: "HT-1-001", heldReasons: [] };

    assert.match(header(execution("running", { attention: waiting })), /href="\/tasks\/HT-1-001"><span class="badge waits" title="Waiting for you: HT-1-001">waits for you</);
    assert.match(header(execution("running", { attention: { ...waiting, runInProgress: true } })), /badge running">running</);
  });
});

describe("the execution page's loops", () => {
  const loops = (round: number, stopReason: "exited" | "limit-reached" | null) => [{ entry: "develop", nodes: ["develop", "review"], closingEdge: "e2", round, max: 3, stopReason }];

  it("says the round of a loop in the facts, and why it ended", () => {
    assert.match(header(execution("running", { loops: loops(2, null) })), /round 2 of 3/);
    assert.match(header(execution("done", { loops: loops(3, "limit-reached") })), /round 3 of 3.*loop limit reached/);
    assert.doesNotMatch(header(execution("done")), /round \d/);
  });
});
