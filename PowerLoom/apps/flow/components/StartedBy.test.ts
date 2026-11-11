import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ExecutionBugs } from "./ExecutionBugs";
import { LinkedExecutions } from "./LinkedExecutions";
import { StartedOverAs } from "./StartedOverAs";
import { StartedBy } from "./StartedBy";

// The components are JSX; tsx compiles it to React.createElement, so React is in scope when they render.
Object.assign(globalThis, { React });

describe("what an execution shows about its start", () => {
  it("says what started it, or by hand", () => {
    assert.equal(renderToStaticMarkup(createElement(StartedBy, { view: { startedBy: "New bug 12345" } })), "<span>Started by: New bug 12345</span>");
    assert.equal(renderToStaticMarkup(createElement(StartedBy, { view: { startedBy: null } })), "<span>Started by: by hand</span>");
  });

  it("links the execution a start over began from, and on that one the execution that replaced it", () => {
    const started = renderToStaticMarkup(createElement(StartedBy, { view: { startedBy: "Start over of FX-1" } }));
    const replaced = renderToStaticMarkup(createElement(StartedOverAs, { view: { startedOverAs: "FX-2" } }));

    assert.match(started, /^<span>Started by: Start over of <a href="[^"]*FX-1">FX-1<\/a><\/span>$/);
    assert.match(replaced, /^<span>Started over as <a href="[^"]*FX-2">FX-2<\/a><\/span>$/);
    assert.equal(renderToStaticMarkup(createElement(StartedOverAs, { view: { startedOverAs: null } })), "");
  });

  it("reads a refusal that names executions with each one linked", () => {
    const html = renderToStaticMarkup(createElement(LinkedExecutions, { text: "FX-1 was started over as FX-2; use FX-2." }));

    assert.equal(html.match(/<a /g)?.length, 3);
    assert.match(html, /^<a href="[^"]*FX-1">FX-1<\/a> was started over as <a href="[^"]*FX-2">FX-2<\/a>; use <a href="[^"]*FX-2">FX-2<\/a>\.$/);
  });

  it("lists the bugs its tasks found, each linked to its PBI page", () => {
    const html = renderToStaticMarkup(createElement(ExecutionBugs, { bugs: [{ adoId: 7, title: "It breaks", url: "http://web/pbis/7" }] }));

    assert.match(html, /Bugs found:/);
    assert.match(html, /href="http:\/\/web\/pbis\/7"/);
    assert.match(html, /PBI-7 It breaks/);
  });
});
