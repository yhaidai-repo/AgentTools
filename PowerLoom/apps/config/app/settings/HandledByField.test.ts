import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { HandledByField } from "./HandledByField";

// The components are JSX; tsx compiles it to React.createElement, so React is in scope when they render.
Object.assign(globalThis, { React });

const render = (handler: "management" | "flow", flowInstalled: boolean) => renderToStaticMarkup(createElement(HandledByField, { handler, flowInstalled }));

describe("the Handled by choice of a sync card", () => {
  it("says in one line what each choice does and selects the saved handler", () => {
    const html = render("management", true);

    assert.match(html, /Handled by/);
    assert.match(html, /Management creates agent tasks, Flow raises trigger events/);
    assert.match(html, /<select name="handler"/);
    assert.match(html, /<option value="management" selected="">Management<\/option>/);
    assert.match(html, /<option value="flow">Flow<\/option>/);
  });

  it("offers Flow only when the Flow app is installed, or when the vault already chose it", () => {
    assert.doesNotMatch(render("management", false), /value="flow"/);
    assert.match(render("flow", false), /<option value="flow" selected="">Flow<\/option>/);
  });
});
