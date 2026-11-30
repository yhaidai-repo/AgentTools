import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ItemParts } from "../models/ItemParts";
import type { TaskButtonProps } from "../models/TaskButtonProps";
import type { TaskHrefs } from "../models/TaskHrefs";
import { TaskActions } from "./ItemHeader";

// The components are JSX; tsx compiles it to React.createElement, so React is in scope when they render.
Object.assign(globalThis, { React });

const named = (name: string) => (props: TaskButtonProps) => createElement("button", { "data-in-header": props.inHeader ? "yes" : "no", "data-primary": props.isPrimary ? "yes" : "no" }, name);

const parts = { RerunButton: named("RERUN BUTTONS"), StopButton: named("Stop"), CancelButton: named("Cancel task"), DeleteButton: named("Delete"), continueAction: createElement("button", null, "Chat with Claude") } as unknown as ItemParts;
const hrefs = { execution: (id: string) => `/executions/${id}` } as unknown as TaskHrefs;

function task(fields: Record<string, unknown>) {
  return { id: "XT-012", pbiId: null, assignee: "agent:*", kind: "research", status: "blocked", attempts: 0, heldBy: [], data: null, flowExecutionId: null, inFinishedExecution: false, ...fields };
}

const render = (item: Record<string, unknown>, noHrefs = false) => renderToStaticMarkup(createElement(TaskActions, { item: item as never, hrefs: noHrefs ? ({ execution: () => "" } as unknown as TaskHrefs) : hrefs, parts }));

describe("a task's header actions", () => {
  it("offers Continue and Re-run beside Chat with <agent> on a blocked task, with Continue filled", () => {
    const html = render(task({ status: "blocked" }));

    assert.match(html, /data-in-header="yes" data-primary="yes">RERUN BUTTONS<\/button><button>Chat with Claude<\/button>/);
    assert.doesNotMatch(html, /Continue in the flow/);
  });

  it("offers them on a done, a cancelled and a failed-and-waiting task, with Continue outlined", () => {
    for (const fields of [{ status: "done" }, { status: "cancelled" }, { status: "open", attempts: 1 }]) {
      assert.match(render(task(fields)), /data-in-header="yes" data-primary="no">RERUN BUTTONS/, JSON.stringify(fields));
    }
  });

  it("offers neither on a fresh open task, a running one, a human task or a task waiting for a flow", () => {
    for (const fields of [{ status: "open" }, { status: "in-progress" }, { assignee: "human", status: "done" }, { status: "blocked", data: { forFlow: "FL-003" } }]) {
      assert.doesNotMatch(render(task(fields)), /RERUN BUTTONS|Continue in the flow/, JSON.stringify(fields));
    }
  });

  it("sends a blocked step of a finished execution to that execution, where Continue is not refused", () => {
    const html = render(task({ status: "blocked", flowExecutionId: "FX-209", inFinishedExecution: true }));

    assert.match(html, /<a class="button secondary"[^>]* href="\/executions\/FX-209">Continue in the flow<\/a>/);
    assert.doesNotMatch(html, /RERUN BUTTONS/);
  });

  it("shows no link where the Flow app is not installed", () => {
    assert.doesNotMatch(render(task({ status: "blocked", flowExecutionId: "FX-209", inFinishedExecution: true }), true), /Continue in the flow/);
  });

  it("has no Close the task control in the header of a human task waiting for you: the section below is the one", () => {
    const html = render(task({ assignee: "human", kind: "human", status: "open" }));

    assert.doesNotMatch(html, /Close the task/);
    assert.doesNotMatch(html, /href="#answer"/);
  });

  it("still links a waiting question to its answer", () => {
    assert.match(render(task({ assignee: "human", kind: "question", status: "open" })), /<a class="button" href="#answer">Answer<\/a>/);
  });

  it("puts Stop on a task in progress", () => {
    assert.match(render(task({ status: "in-progress" })), /Stop/);
  });
});
