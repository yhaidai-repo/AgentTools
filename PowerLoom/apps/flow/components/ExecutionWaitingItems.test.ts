import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { PersonItem } from "@powerloom/core/src/models/PersonItem";
import type { ExecutionView } from "@/lib/views";
import { ExecutionWaitingItems } from "./ExecutionWaitingItems";

Object.assign(globalThis, { React });

const NO_USAGE = { runs: 0, tokens: 0, costUsd: 0, durationMs: 0, workingMs: 0 };
const question = (id: string): PersonItem => ({ id, kind: "question", status: "open", title: `Answer ${id}`, pbiId: 7, flowExecutionId: null, parentId: "RT-7-001" });
const asked = [question("Q-7-002"), question("Q-7-003"), question("Q-7-004"), question("Q-7-005")];
const fact = (id: string): PersonItem => ({ ...question(id), isFactProposal: true });
const execution = (status: ExecutionView["status"], waitingFor: PersonItem[], factsToConfirm: PersonItem[] = []): ExecutionView => ({ id: "FX-3", flowId: "f", flowName: "Flow", flowVersion: 1, status, error: null, startedAt: "2026-11-11T08:00:00Z", finishedAt: null, target: { kind: "pbi", label: "PBI-7", url: "/pbis/7" }, title: "PBI-7 · Check the invoice", definition: { nodes: [], edges: [] }, steps: [], runs: [], loops: [], progress: { done: 0, total: 0 }, usage: NO_USAGE, startedBy: null, startedOverAs: null, bugs: [], attention: { runInProgress: false, startable: false, waitingForItemId: waitingFor[0]?.id ?? null, waitingFor, heldReasons: [] }, factsToConfirm });

function waitingItems(view: ExecutionView): string {
  return renderToStaticMarkup(createElement(ExecutionWaitingItems, { execution: view }));
}

describe("the items an execution waits on you for", () => {
  it("lists every open question its steps wait for, each linked to its page", () => {
    const html = waitingItems(execution("running", asked));

    assert.match(html, /Waiting on you/);

    for (const item of asked) {
      assert.match(html, new RegExp(`href="/tasks/${item.id}"`));
      assert.match(html, new RegExp(`Answer ${item.id}`));
    }
  });

  it("shows nothing while no step waits for a person's item", () => {
    assert.equal(waitingItems(execution("running", [])), "");
  });

  it("shows nothing once the execution has ended", () => {
    assert.equal(waitingItems(execution("cancelled", asked)), "");
  });
});

describe("the facts to confirm", () => {
  it("come after what it waits for, read as not blocking, and are not counted", () => {
    const html = waitingItems(execution("running", asked, [fact("Q-7-009")]));

    assert.ok(html.indexOf("Q-7-005") < html.indexOf("Q-7-009"));
    assert.match(html, /fact to confirm · doesn&#x27;t block/);
    assert.match(html, /<small>4<\/small>/);
    assert.equal(html.match(/waits for you/g)?.length, 4);
  });

  it("are listed alone under their own title, with no count, while it waits for nothing", () => {
    const html = waitingItems(execution("done", [], [fact("Q-7-009")]));

    assert.match(html, /Facts to confirm/);
    assert.doesNotMatch(html, /Waiting on you|<small>/);
    assert.match(html, /href="\/tasks\/Q-7-009"/);
  });
});
