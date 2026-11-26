import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { CallSettings } from "@/models/CallSettings";
import { CallSettingsPanel } from "./CallSettingsPanel";

// The components are JSX; tsx compiles it to React.createElement, so React is in scope when they render.
Object.assign(globalThis, { React });

const render = (settings: CallSettings) => renderToStaticMarkup(createElement(CallSettingsPanel, { settings, onChange: () => undefined }));

describe("a call's limits", () => {
  it("show the defaults while the connection sets none: 5 calls as the empty field's hint and Live", () => {
    const html = render({});

    assert.match(html, /<input type="number" min="1"[^>]*placeholder="5"[^>]*value=""/);
    assert.match(html, /class="approval-option active" aria-pressed="true">Live</);
  });

  it("offer no approval of their own: the flow's mode decides", () => {
    assert.doesNotMatch(render({}), /Call approval|>Flow<|>Ask<|>Auto</);
  });

  it("show what the connection sets", () => {
    const html = render({ maxCalls: 2, mode: "task" });

    assert.match(html, /value="2"/);
    assert.match(html, /class="approval-option active" aria-pressed="true">Task</);
    assert.match(html, /aria-invalid="false"/);
  });
});
