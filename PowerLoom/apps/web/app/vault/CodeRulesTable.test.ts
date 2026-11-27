import assert from "node:assert/strict";
import { it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { CodeRuleRow } from "@/models/CodeRuleRow";
import { CodeRulesTable } from "./CodeRulesTable";

// The table's JSX compiles to React.createElement under tsx, which expects React in scope.
(globalThis as { React?: unknown }).React = React;

const rule = (id: string, extra: Partial<CodeRuleRow> = {}): CodeRuleRow => ({
  key: `shop/${id}`, id, note: "shop", repo: "shop", path: "code-rules/shop.md", title: `title ${id}`, category: "Naming", origin: "lesson", appliesTo: "Services",
  why: "clarity", sources: ["PR 1", "PR 2"], quote: "", example: { do: "good()", dont: "bad()" }, statusLabel: "In use", isActive: true, created: "2026-11-14", ...extra,
});

const render = (rows: CodeRuleRow[]) => renderToStaticMarkup(createElement(CodeRulesTable, { rows, noteLinks: { "code-rules/shop.md": "obsidian://open?vault=work&file=x" }, replacementsByNote: {}, categories: ["Naming"] }));

it("lists ids, origin words, status labels and the fold with why, example and sources", () => {
  const html = render([rule("RV-001"), rule("RV-002", { origin: "decision" }), rule("GR-001", { repo: null, note: "global", origin: "hand" })]);

  assert.match(html, /RV-001/);
  assert.match(html, /Missed in a review/);
  assert.match(html, /From a fix you declined/);
  assert.match(html, /Added by hand/);
  assert.match(html, /register-status open">In use/);
  assert.match(html, /Why and example/);
  assert.match(html, /<pre><code>bad\(\)<\/code><\/pre>/);
  assert.match(html, /<div>PR 2<\/div>/);
  assert.match(html, /href="obsidian:/);
});

it("offers a checkbox only on active repo rules", () => {
  const html = render([rule("RV-001"), rule("RV-002", { isActive: false, statusLabel: "No longer needed" }), rule("GR-001", { repo: null, note: "global" })]);

  assert.equal(html.match(/type="checkbox"/g)?.length, 1);
  assert.match(html, /aria-label="Select RV-001"/);
  assert.match(html, /register-status resolved">No longer needed/);
  assert.match(html, /class="settled"/);
});

it("offers Retire only on rules in use, and Make global stays off until a rule is selected", () => {
  const html = render([rule("RV-001"), rule("RV-002", { isActive: false, statusLabel: "No longer needed" })]);

  assert.equal(html.match(/>Retire<\/button>/g)?.length, 1);
  assert.match(html, /<button type="button" disabled="">Make global…<\/button>/);
});
