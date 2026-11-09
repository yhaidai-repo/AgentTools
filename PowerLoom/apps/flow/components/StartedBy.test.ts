import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ExecutionBugs } from "./ExecutionBugs";
import { StartedBy } from "./StartedBy";

// The components are JSX; tsx compiles it to React.createElement, so React is in scope when they render.
Object.assign(globalThis, { React });

describe("what an execution shows about its start", () => {
  it("says what started it, or by hand", () => {
    assert.equal(renderToStaticMarkup(createElement(StartedBy, { view: { startedBy: "New bug 12345" } })), "<span>Started by: New bug 12345</span>");
    assert.equal(renderToStaticMarkup(createElement(StartedBy, { view: { startedBy: null } })), "<span>Started by: by hand</span>");
  });

  it("lists the bugs its tasks found, each linked to its PBI page", () => {
    const html = renderToStaticMarkup(createElement(ExecutionBugs, { bugs: [{ adoId: 7, title: "It breaks", url: "http://web/pbis/7" }] }));

    assert.match(html, /Bugs found:/);
    assert.match(html, /href="http:\/\/web\/pbis\/7"/);
    assert.match(html, /PBI-7 It breaks/);
  });
});
