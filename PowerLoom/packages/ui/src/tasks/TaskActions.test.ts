import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { Children, createElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ItemParts } from "../models/ItemParts";
import type { TaskButtonProps } from "../models/TaskButtonProps";
import { TaskActions } from "./ItemHeader";

// The components are JSX; tsx compiles it to React.createElement, so React is in scope when they render.
Object.assign(globalThis, { React });

const named = (name: string) => (props: TaskButtonProps) => createElement("button", { "data-in-menu": props.inMenu ? "yes" : "no" }, name);

const parts = { RerunButton: named("RERUN BUTTONS"), StopButton: named("Stop"), CancelButton: named("Cancel task"), DeleteButton: named("Delete"), continueAction: createElement("button", null, "Chat with Claude") } as unknown as ItemParts;

function task(fields: Record<string, unknown>) {
  return { id: "XT-012", pbiId: null, assignee: "agent:*", kind: "research", status: "blocked", attempts: 0, heldBy: [], data: null, flowExecutionId: null, inFinishedExecution: false, ...fields };
}

// The ⋯ menu is closed when rendered on the server, so its entries are drawn in place of it.
function withOpenMenu(node: ReactNode): ReactNode {
  return Children.map(node, (child) => {
    const element = child as ReactElement<{ label?: string; children?: ReactNode }> | null;

    if (element?.props?.label === "More actions") {
      return createElement("div", { role: "menu" }, element.props.children);
    }

    return element?.type === React.Fragment ? withOpenMenu(element.props.children) : child;
  });
}

const render = (item: Record<string, unknown>) => renderToStaticMarkup(createElement("div", null, withOpenMenu(TaskActions({ item: item as never, parts }).props.children)));

describe("a task's header actions", () => {
  it("puts Continue and Re-run in the actions menu, above Cancel task and Delete, on a blocked task", () => {
    const html = render(task({ status: "blocked" }));

    assert.match(html, /<button>Chat with Claude<\/button>/);
    assert.match(html, /data-in-menu="yes">RERUN BUTTONS<\/button>/);
    assert.ok(html.indexOf("RERUN BUTTONS") < html.indexOf("Delete"));
  });

  it("offers them on a done, a cancelled and a failed-and-waiting task", () => {
    for (const fields of [{ status: "done" }, { status: "cancelled" }, { status: "open", attempts: 1 }]) {
      assert.match(render(task(fields)), /data-in-menu="yes">RERUN BUTTONS/, JSON.stringify(fields));
    }
  });

  it("offers neither on a fresh open task, a running one, a human task or a task waiting for a flow", () => {
    for (const fields of [{ status: "open" }, { status: "in-progress" }, { assignee: "human", status: "done" }, { status: "blocked", data: { forFlow: "FL-003" } }]) {
      assert.doesNotMatch(render(task(fields)), /RERUN BUTTONS/, JSON.stringify(fields));
    }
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
