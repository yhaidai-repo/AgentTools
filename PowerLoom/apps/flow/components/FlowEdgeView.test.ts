import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ReactFlowProvider } from "@xyflow/react";
import { EdgeControls } from "./FlowEdgeView";

// The components are JSX; tsx compiles it to React.createElement, so React is in scope when they render.
Object.assign(globalThis, { React });

// React Flow draws an edge's controls into a label layer that only a browser has, so they are tested apart from the edge.

describe("a selected connection's controls", () => {
  it("hold the × that removes it and no call settings", () => {
    const controls = createElement(EdgeControls, { id: "e1", style: {} });

    const html = renderToStaticMarkup(createElement(ReactFlowProvider, null, controls));

    assert.equal(html.match(/<button/g)?.length, 1);
    assert.match(html, /aria-label="Remove connection"/);
    assert.doesNotMatch(html, /<input|<select|Max|Live|Task/);
  });
});
