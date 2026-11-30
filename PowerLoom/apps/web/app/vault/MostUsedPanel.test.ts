import assert from "node:assert/strict";
import { it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { NoteUsage } from "@/models/NoteUsage";
import { MostUsedPanel } from "./MostUsedPanel";

// The panel's JSX compiles to React.createElement under tsx, which expects React in scope.
(globalThis as { React?: unknown }).React = React;

it("colours each logged PowerLoom agent with the colour chosen for it", () => {
  const row: NoteUsage = { path: "www-log.md", title: "WWW log", reads: 2, searches: 0, shell: 0, writes: 0, agents: ["claude-code", "powerloom:planner", "powerloom:reviewer"], lastUsed: null };
  const palette = [{ id: "planner", color: "#111111" }, { id: "reviewer", color: "#222222" }];

  const html = renderToStaticMarkup(createElement(MostUsedPanel, { vault: "work", rows: [row], palette, agent: "all" }));

  assert.match(html, /background:#111111/);
  assert.match(html, /background:#222222/);
});
