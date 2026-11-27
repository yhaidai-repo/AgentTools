import assert from "node:assert/strict";
import { it } from "node:test";
import type { CodeRuleRow } from "@/models/CodeRuleRow";
import { codeRuleCategoriesOf, codeRuleFilterOf, codeRuleNotesOf, filterCodeRules, orderCodeRules } from "./codeRuleRows";

const rule = (note: string, id: string, extra: Partial<CodeRuleRow> = {}): CodeRuleRow => ({
  key: `${note}/${id}`, id, note, repo: note === "global" ? null : note, path: `code-rules/${note}.md`, title: `title ${id}`, category: "Naming", origin: "lesson",
  appliesTo: "Services", why: "because", sources: [], quote: "", example: null, statusLabel: "In use", isActive: true, created: null, ...extra,
});

const ROWS = [rule("shop", "RV-010"), rule("shop", "RV-002", { category: "Data access" }), rule("api", "RV-001", { isActive: false }), rule("global", "GR-001", { why: "money is decimal" })];

it("filters by note, category, status and a case-insensitive search of id, title, applies to and why", () => {
  const all = { note: "all", category: "all", onlyActive: false, search: "" };

  assert.equal(filterCodeRules(ROWS, all).length, 4);
  assert.deepEqual(filterCodeRules(ROWS, { ...all, note: "shop" }).map((row) => row.id), ["RV-010", "RV-002"]);
  assert.deepEqual(filterCodeRules(ROWS, { ...all, category: "Data access" }).map((row) => row.id), ["RV-002"]);
  assert.equal(filterCodeRules(ROWS, { ...all, onlyActive: true }).length, 3);
  assert.deepEqual(filterCodeRules(ROWS, { ...all, search: "MONEY" }).map((row) => row.id), ["GR-001"]);
  assert.deepEqual(filterCodeRules(ROWS, { ...all, search: "rv-001" }).map((row) => row.id), ["RV-001"]);
});

it("orders global first, repos A to Z, then category, then the id number", () => {
  assert.deepEqual(orderCodeRules(ROWS).map((row) => row.id), ["GR-001", "RV-001", "RV-002", "RV-010"]);
});

it("lists the notes with rules in use, global first, and the categories sorted", () => {
  assert.deepEqual(codeRuleNotesOf(ROWS).map((note) => [note.note, note.activeCount]), [["global", 1], ["api", 0], ["shop", 2]]);
  assert.deepEqual(codeRuleCategoriesOf(ROWS), ["Data access", "Naming"]);
});

it("falls back to the defaults for unknown values", () => {
  assert.deepEqual(codeRuleFilterOf({ note: "nope", category: "nope", rules: "x" }, ROWS), { note: "all", category: "all", onlyActive: true, search: "" });
  assert.deepEqual(codeRuleFilterOf({ note: "shop", category: "Naming", rules: "all", q: " money " }, ROWS), { note: "shop", category: "Naming", onlyActive: false, search: "money" });
});
