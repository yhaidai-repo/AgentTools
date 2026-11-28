import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { EntryMark } from "./EntryMark";

// The components are JSX; tsx compiles it to React.createElement, so React is in scope when they render.
Object.assign(globalThis, { React });

describe("a card's entry mark", () => {
  it("tags the Coordinator's card as the entry, with nothing to click", () => {
    const html = renderToStaticMarkup(createElement(EntryMark, { label: "Coordinator" }));

    assert.match(html, /<span class="agent-node-entry"[^>]*>entry<\/span>/);
    assert.doesNotMatch(html, /<button/);
  });
});
