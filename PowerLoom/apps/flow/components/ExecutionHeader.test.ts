import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement, isValidElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { actionsOffered } from "@/lib/executionRerun";
import type { ExecutionView } from "@/lib/views";
import type { ExecutionActions } from "@/models/ExecutionActions";
import type { FlowAgent } from "@/models/FlowAgent";
import { ExecutionHeader, ExecutionMenuItems } from "./ExecutionHeader";

Object.assign(globalThis, { React });

const NO_USAGE = { runs: 0, tokens: 0, costUsd: 0, durationMs: 0 };
const execution = (status: ExecutionView["status"], extra: Partial<ExecutionView> = {}): ExecutionView => ({ id: "FX-3", flowId: "f", flowName: "Flow", flowVersion: 1, status, error: null, startedAt: "2026-11-11T08:00:00Z", finishedAt: null, target: { kind: "pbi", label: "PBI-7", url: "/pbis/7" }, definition: { nodes: [], edges: [] }, steps: [], runs: [], loops: [], progress: { done: 0, total: 0 }, usage: NO_USAGE, startedBy: "Start over of FX-1", startedOverAs: null, bugs: [], attention: { runInProgress: false, startable: false, waitingForItemId: null, heldReasons: [] }, ...extra });
const actions: ExecutionActions = { busy: false, problem: null, rerun: async () => undefined, startOver: async () => undefined, cancel: async () => undefined };
const run = { runId: 7, agent: "plan", taskId: "XT-1", taskTitle: "Plan", outcome: "running", startedAt: "2026-11-11T08:00:00Z", taskUrl: "/tasks/XT-1", runUrl: "/runs/7" } as ExecutionView["runs"][number];
const waiting = { runInProgress: false, startable: false, waitingForItemId: "HT-1-001", heldReasons: [] };

function header(view: ExecutionView, options: { busy?: boolean; isCancelling?: boolean; labels?: Map<string, string>; agents?: FlowAgent[] } = {}): string {
  return renderToStaticMarkup(createElement(ExecutionHeader, { execution: view, labels: options.labels ?? new Map(), agents: options.agents ?? [], busy: options.busy ?? false, isCancelling: options.isCancelling ?? false, onCancel: () => undefined, actions }));
}

// The ⋯ menu renders its entries only while it is open, so they are tested apart from the header.
function menuProps(view: ExecutionView, options: { busy?: boolean; isCancelling?: boolean; onStartOver?: () => void; onCancel?: () => void } = {}) {
  return { offered: actionsOffered(view), busy: options.busy ?? false, isCancelling: options.isCancelling ?? false, onStartOver: options.onStartOver ?? (() => undefined), onCancel: options.onCancel ?? (() => undefined) };
}

function menu(view: ExecutionView, options: Parameters<typeof menuProps>[1] = {}): string {
  return renderToStaticMarkup(createElement(ExecutionMenuItems, menuProps(view, options)));
}

function menuEntries(view: ExecutionView, options: Parameters<typeof menuProps>[1] = {}): ReactElement<{ onClick: () => void }>[] {
  const fragment = ExecutionMenuItems(menuProps(view, options)) as ReactElement<{ children: unknown[] }>;

  return fragment.props.children.filter(isValidElement) as ReactElement<{ onClick: () => void }>[];
}

// The actions' state rule is the page's own (actionsOffered): the header is given the execution, not what to show.
describe("the execution page's actions", () => {
  it("offers Re-run as the button and Start over in the menu on a failed, cancelled or done execution", () => {
    for (const status of ["failed", "cancelled", "done"] as const) {
      const html = header(execution(status));

      assert.match(html, /<button type="button" class="secondary">Re-run<\/button>/, status);
      assert.doesNotMatch(html, />Start over</, status);
      assert.match(html, /aria-label="More actions"/, status);
      assert.match(menu(execution(status)), /class="menu-item" role="menuitem">Start over</, status);
      assert.doesNotMatch(menu(execution(status)), /Cancel/, status);
    }
  });

  it("offers Start over as the button and Cancel execution in the menu while it runs, and no Re-run", () => {
    const html = header(execution("running"));

    assert.doesNotMatch(html, />Re-run</);
    assert.match(html, /<button type="button" class="secondary">Start over<\/button>/);
    assert.doesNotMatch(html, />Cancel execution</);
    assert.match(html, /aria-label="More actions"/);
    assert.match(menu(execution("running")), /class="menu-item" role="menuitem">Cancel execution</);
    assert.doesNotMatch(menu(execution("running")), />Start over</);
  });

  it("calls the page's cancel, which asks first, and the start over of the actions", () => {
    const calls: string[] = [];
    const options = { onStartOver: () => calls.push("start over"), onCancel: () => calls.push("cancel") };

    menuEntries(execution("running"), options)[0].props.onClick();
    menuEntries(execution("done"), options)[0].props.onClick();

    assert.deepEqual(calls, ["cancel", "start over"]);
  });

  it("offers neither Re-run nor Start over once it was started over, in any state, and says where it went", () => {
    for (const status of ["failed", "cancelled", "done", "running"] as const) {
      const replaced = execution(status, { startedOverAs: "FX-4" });
      const html = header(replaced);

      assert.doesNotMatch(html, />Re-run</, status);
      assert.doesNotMatch(html, />Start over</, status);
      assert.doesNotMatch(menu(replaced), />Start over</, status);
      assert.match(html, /Started over as <a [^>]*>FX-4<\/a>/, status);
    }
  });

  it("keeps only the menu with Cancel on a running execution that was started over, and no actions once it is over", () => {
    const replaced = execution("running", { startedOverAs: "FX-4" });

    assert.match(header(replaced), /aria-label="More actions"/);
    assert.match(menu(replaced), />Cancel execution</);
    assert.doesNotMatch(header(execution("done", { startedOverAs: "FX-4" })), /hero-actions/);
  });

  it("disables the actions while one is under way and reads Cancelling only for a cancel", () => {
    const acting = header(execution("running"), { busy: true });
    const cancelling = header(execution("running"), { busy: true, isCancelling: true });

    assert.match(acting, /<button[^>]*disabled=""[^>]*>Start over</);
    assert.doesNotMatch(acting, /Cancelling/);
    assert.match(menu(execution("running"), { busy: true }), /<button[^>]*disabled=""[^>]*>Cancel execution</);
    assert.match(menu(execution("done"), { busy: true }), /<button[^>]*disabled=""[^>]*>Start over</);
    assert.match(cancelling, /aria-label="Cancelling…">Cancelling…/);
    assert.match(menu(execution("running"), { busy: true, isCancelling: true }), /<button[^>]*disabled=""[^>]*>Cancelling…</);
  });

  it("puts the task waiting on a person first, as the filled button", () => {
    const html = header(execution("running", { attention: waiting }));

    assert.match(html, /<div class="hero-actions"><a class="button" href="\/tasks\/HT-1-001">Open the task waiting on you<\/a>/);
    assert.doesNotMatch(header(execution("running")), /Open the task waiting on you/);
    assert.doesNotMatch(header(execution("done", { attention: waiting })), /Open the task waiting on you|Waiting on you/);
  });
});

describe("the execution page's id line and title", () => {
  it("shows the id, the kind and the status", () => {
    assert.match(header(execution("done")), /<span class="id">FX-3<\/span><span class="kind-tag kind-flow">Execution<\/span><span class="work-status good">Done<\/span>/);
  });

  it("says waiting on you, linked to the task, only while a person's task is open and no run is in progress", () => {
    assert.match(header(execution("running", { attention: waiting })), /href="\/tasks\/HT-1-001"><span class="work-status attention" title="Waiting for you: HT-1-001">Waiting on you</);
    assert.match(header(execution("running", { attention: { ...waiting, runInProgress: true } })), /work-status running">Running</);
  });

  it("keeps the title plain: the flow and what it runs for", () => {
    assert.match(header(execution("done")), /<h1 class="item-title-head">Flow → PBI-7<\/h1>/);
  });
});

describe("the execution page's facts", () => {
  it("links the target, where the execution came from and the flow with its version", () => {
    const html = header(execution("done"));

    assert.match(html, /<b>Target<\/b><a [^>]*href="\/pbis\/7">PBI-7<\/a>/);
    assert.match(html, /<b>Started by<\/b>Start over of <a [^>]*>FX-1<\/a>/);
    assert.match(html, /<b>Flow<\/b><a [^>]*href="\/\?flow=f">Flow<\/a> <span class="mono">v1<\/span>/);
  });

  it("says Manual when a person started it", () => {
    assert.match(header(execution("done", { startedBy: null })), /<b>Started by<\/b>Manual</);
  });

  it("says when it started with the exact time on hover, and live while it runs", () => {
    const html = header(execution("running"));

    assert.match(html, /<b>Started<\/b><span class="mono"><time dateTime="2026-11-11T08:00:00.000Z" title="[^"]+">[^<]*(<!-- -->)? ago<\/time>/);
    assert.doesNotMatch(html, /<b>Finished<\/b>/);
    assert.match(html, /<span class="live">live<\/span>/);
  });

  it("says when it finished once it is over", () => {
    const html = header(execution("done", { finishedAt: "2026-11-11T09:00:00Z" }));

    assert.match(html, /<b>Finished<\/b><span class="mono"><time dateTime="2026-11-11T09:00:00.000Z"/);
    assert.doesNotMatch(html, /class="live"/);
  });
});

describe("the execution page's numbers", () => {
  it("shows the task waiting on a person with its title, only while one waits", () => {
    const html = header(execution("running", { attention: waiting, waitingTitle: "Approve the plan" }));

    assert.match(html, /<div class="hero-stat warn" title="Approve the plan"><div class="hero-stat-label">Waiting on you<\/div><div class="hero-stat-value">1 task<small>Approve the plan<\/small>/);
    assert.doesNotMatch(header(execution("running")), /hero-stat-label">Waiting on you/);
  });

  it("shows the steps done, and every run with how many failed", () => {
    const runs = [{ ...run, outcome: "failed" }, { ...run, runId: 8, outcome: "success" }, { ...run, runId: 9 }] as ExecutionView["runs"];
    const usage = { runs: 2, tokens: 1500, costUsd: 3.8, durationMs: 60_000 };
    const html = header(execution("running", { runs, usage, progress: { done: 3, total: 5 } }));

    assert.match(html, /hero-stat-label">Steps<\/div><div class="hero-stat-value">3 of 5</);
    assert.match(html, /hero-stat-label">Runs<\/div><div class="hero-stat-value">3<small>1 failed<\/small>/);
    assert.match(html, /hero-stat-label">Agent time<\/div>/);
    assert.match(html, /hero-stat-label">Cost<\/div><div class="hero-stat-value">\$3\.80</);
  });
});

describe("the execution page's track", () => {
  const definition = { nodes: [{ id: "plan", agent: "planner" }], edges: [] } as unknown as ExecutionView["definition"];
  const steps = [{ nodeId: "plan", agent: "planner", status: "in-progress", kind: "plan" }] as unknown as ExecutionView["steps"];
  const agents = [{ id: "planner", label: "Planner" }] as unknown as FlowAgent[];

  it("draws a station per step, named by its agent", () => {
    const html = header(execution("running", { definition, steps }), { agents });

    assert.match(html, /class="station current[^"]*"/);
    assert.match(html, /<span class="station-name">Planner<\/span>/);
  });

  it("draws none for an execution without steps", () => {
    assert.doesNotMatch(header(execution("running")), /class="metro/);
  });
});

describe("the execution page's running strips", () => {
  it("shows one strip per run in progress, with the agent's label, the task and the run", () => {
    const html = header(execution("running", { runs: [run, { ...run, runId: 8 }] }), { labels: new Map([["plan", "Planner"]]) });

    assert.equal(html.match(/class="running-strip"/g)?.length, 2);
    assert.match(html, /<b>Planner<\/b> is working/);
    assert.match(html, /href="\/runs\/7"/);
  });

  it("shows none while no run is in progress", () => {
    assert.doesNotMatch(header(execution("running", { runs: [{ ...run, outcome: "success" }] })), /running-strip/);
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
