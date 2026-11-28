import assert from "node:assert/strict";
import { it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { RegisterRow } from "@/models/RegisterRow";
import { RegisterTable } from "./RegisterTable";

// The table's JSX compiles to React.createElement under tsx, which expects React in scope.
(globalThis as { React?: unknown }).React = React;

const fact = (id: string, status: string, extra: Partial<RegisterRow> = {}): RegisterRow => ({
  key: `shop-${id}`, id, project: "shop", title: `claim ${id}`, path: "shop/shop-facts.md", facts: ["re-check after 2026-11-30", "checked in: OrderArchiver.Run"],
  status, isOpen: true, needsAttention: status === "Stale", date: "2026-11-01", ...extra,
});

it("lists a fact with its id, claim, status, re-check date and checked-in line, and links a stale fact to its finding", () => {
  const rows = [fact("FACT-001", "Current"), fact("FACT-002", "Stale", { finding: { id: "F-0007", pbiId: null } })];

  const html = renderToStaticMarkup(createElement(RegisterTable, { vault: "work", rows, onlyOpen: true, projects: ["shop"] }));

  assert.match(html, /FACT-001/);
  assert.match(html, /claim FACT-002/);
  assert.match(html, /re-check after 2026-11-30/);
  assert.match(html, /checked in: OrderArchiver\.Run/);
  assert.match(html, /register-status attention">Stale/);
  assert.match(html, /register-status open">Current/);
  assert.equal(html.match(/href="\/tasks\/F-0007"/g)?.length, 1);
});

it("links a finding under a PBI to its page under the PBI", () => {
  const html = renderToStaticMarkup(createElement(RegisterTable, { vault: "work", rows: [fact("FACT-003", "Stale", { finding: { id: "F-0008", pbiId: 41 } })], onlyOpen: true, projects: ["shop"] }));

  assert.match(html, /href="\/pbis\/41\/items\/F-0008"/);
});

it("shows a project chip only for one of the vault's projects", () => {
  const rows = [fact("FACT-004", "Current"), fact("WWW-065", "open", { key: "WWW-065-0", project: "none (not project-specific)" })];

  const html = renderToStaticMarkup(createElement(RegisterTable, { vault: "work", rows, onlyOpen: true, projects: ["shop"] }));

  assert.equal(html.match(/class="project-tag"/g)?.length, 1);
  assert.doesNotMatch(html, /not project-specific/);
});
