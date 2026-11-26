import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { EntryMark } from "./EntryMark";

// The components are JSX; tsx compiles it to React.createElement, so React is in scope when they render.
Object.assign(globalThis, { React });

const render = (isEntry: boolean) => renderToStaticMarkup(createElement(EntryMark, { label: "Coordinator", isEntry, onMark: () => undefined }));

describe("a card's entry mark", () => {
  it("tags the entry", () => {
    assert.match(render(true), /<span class="agent-node-entry"[^>]*>entry<\/span>/);
  });

  it("offers every other card to become the entry", () => {
    assert.match(render(false), /<button type="button" class="node-set-entry nodrag nopan"[^>]*aria-label="Make Coordinator the entry">set entry<\/button>/);
  });
});
