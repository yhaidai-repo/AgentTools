import assert from "node:assert/strict";
import { it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ConnectGate } from "@/components/ConnectGate";

const FORM = createElement("form", { className: "field-grid" }, createElement("input", { name: "orgUrl", required: true }), createElement("button", { "data-action": "test" }, "Test connection"));

function render(isConnected: boolean): string {
  // Match the isolated JSX runner's React binding without changing Next's component compilation.
  const previous = Reflect.get(globalThis, "React");

  Reflect.set(globalThis, "React", React);

  try {
    return renderToStaticMarkup(createElement(ConnectGate, { title: "Azure DevOps", description: "Reads PBIs.", isConnected, children: FORM }));
  } finally {
    if (previous === undefined) {
      Reflect.deleteProperty(globalThis, "React");
    } else {
      Reflect.set(globalThis, "React", previous);
    }
  }
}

it("reads Not connected with a Connect button, and shows no field or test button, for an integration the vault never saved", () => {
  const html = render(false);

  assert.match(html, /Azure DevOps/);
  assert.match(html, /Not connected/);
  assert.match(html, /<button type="button">Connect<\/button>/);
  assert.doesNotMatch(html, /<input/);
  assert.doesNotMatch(html, /Test connection/);
});

it("shows the integration's own form once the vault saved it", () => {
  const html = render(true);

  assert.match(html, /<input [^>]*name="orgUrl"/);
  assert.match(html, /Test connection/);
  assert.doesNotMatch(html, /Not connected/);
});
