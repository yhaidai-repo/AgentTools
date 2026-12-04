import assert from "node:assert/strict";
import { it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { TestCaseBand } from "@/models/TestCaseBand";
import type { TestCaseRow } from "@/models/TestCaseRow";
import { TestCasesTable } from "./TestCasesTable";

// The table's JSX compiles to React.createElement under tsx, which expects React in scope.
(globalThis as { React?: unknown }).React = React;

const row = (id: string, extra: Partial<TestCaseRow> = {}): TestCaseRow => ({
  key: `A/${id}`, id, repo: "A", feature: "login", path: "test-cases/A/login.md", title: `title ${id}`, status: "Active", origin: "agent", criterion: "signs in", source: "PBI-1", data: "", steps: ["open", "type"], expected: "in",
  verdict: null, resultDetail: "", history: "", ...extra,
});

const band = (rows: TestCaseRow[], extra: Partial<TestCaseBand> = {}): TestCaseBand => ({ repo: "A", feature: "login", color: "var(--series-1)", activeCount: 2, featureNotes: [], rows, ...extra });

const render = (bands: TestCaseBand[], openKey: string | null = null) => renderToStaticMarkup(createElement(TestCasesTable, { bands, noteLinks: { "test-cases/A/login.md": "obsidian://open?vault=work&file=x" }, openKey }));

it("names the repo and each feature once, and says there are no feature notes when the list is empty", () => {
  const html = render([band([row("CASE-001"), row("CASE-002")])]);

  assert.equal(html.match(/class="table-section-row"/g)?.length, 1);
  assert.equal(html.match(/class="table-band-name">login</g)?.length, 1);
  assert.match(html, /2 in use · no feature notes/);
});

it("lists the feature notes when it has them", () => {
  assert.match(render([band([row("CASE-001")], { featureNotes: ["notes/login.md"] })]), /2 in use · notes\/login\.md/);
});

it("offers Approve only for a Draft and Retire only for a case in use", () => {
  const html = render([band([row("CASE-001", { status: "Draft" }), row("CASE-002"), row("CASE-003", { status: "Retired" })])]);

  assert.match(html, /aria-label="Approve CASE-001"/);
  assert.doesNotMatch(html, /aria-label="Approve CASE-00[23]"/);
  assert.match(html, /aria-label="Retire CASE-002"/);
  assert.doesNotMatch(html, /aria-label="Retire CASE-003"/);
  assert.match(html, /table-band-member settled/);
});

it("shows the last result with its verdict, or Never run", () => {
  const html = render([band([row("CASE-001", { verdict: "fail", resultDetail: "2026-12-01 build abc RUN-7" }), row("CASE-002")])]);

  assert.match(html, /case-verdict fail">Failed<\/span> <span class="muted">2026-12-01 build abc RUN-7/);
  assert.match(html, /Never run/);
});

it("opens the case a link names and no other", () => {
  const html = render([band([row("CASE-001"), row("CASE-002")])], "A/CASE-002");

  assert.equal(html.match(/class="case-details"/g)?.length, 1);
  assert.match(html, /<li>open<\/li><li>type<\/li>/);
  assert.match(html, /href="obsidian:/);
});

it("hides the regression tick of a feature with no Active case", () => {
  assert.doesNotMatch(render([band([row("CASE-001")], { activeCount: 0 })]), /for a regression run/);
});
