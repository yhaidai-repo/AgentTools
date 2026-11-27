import assert from "node:assert/strict";
import { it } from "node:test";
import type { CodeRuleRow } from "@/models/CodeRuleRow";
import { promoteCandidateOf, replacementsByNoteOf, replacementsFor, retireTargetOf } from "./codeRuleChoices";

const rule = (id: string, note: string, extra: Partial<CodeRuleRow> = {}): CodeRuleRow => ({
  key: `${note}/${id}`, id, note, repo: note === "global" ? null : note, path: `code-rules/${note}.md`, title: `title ${id}`, category: "Naming", origin: "lesson",
  appliesTo: "Services", why: "clarity", sources: [], quote: "", example: null, statusLabel: "In use", isActive: true, created: null, ...extra,
});

const rows = [rule("RV-001", "shop"), rule("RV-002", "shop"), rule("RV-003", "shop", { isActive: false }), rule("RV-001", "billing"), rule("GR-001", "global")];

it("offers a repo rule the other rules in use of its note and the global ones, never itself or a retired rule", () => {
  const byNote = replacementsByNoteOf(rows);

  const choices = replacementsFor(rows[0], byNote);

  assert.deepEqual(choices.map((choice) => choice.id), ["RV-002", "GR-001"]);
});

it("offers a global rule only the other global rules", () => {
  const byNote = replacementsByNoteOf([...rows, rule("GR-002", "global")]);

  const choices = replacementsFor(rows[4], byNote);

  assert.deepEqual(choices.map((choice) => choice.id), ["GR-002"]);
});

it("shortens a long title in the replacement choices", () => {
  const byNote = replacementsByNoteOf([rule("RV-001", "shop", { title: "x".repeat(200) }), rule("RV-002", "shop")]);

  const choices = replacementsFor(rows[1], byNote);

  assert.equal(choices[0].title.length, 90);
  assert.ok(choices[0].title.endsWith("…"));
});

it("maps a row to what Retire and Make global need", () => {
  assert.deepEqual(retireTargetOf(rows[4]), { id: "GR-001", repo: null, title: "title GR-001" });
  assert.deepEqual(promoteCandidateOf(rows[0]), { id: "RV-001", repo: "shop", title: "title RV-001", appliesTo: "Services", why: "clarity", category: "Naming" });
});
