import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CodeRuleRow } from "@/models/CodeRuleRow";
import { codeRuleBandsOf } from "./codeRuleBands";

function rule(id: string, repo: string | null, category: string): CodeRuleRow {
  return { key: `${repo}/${id}`, id, note: repo ?? "global", repo, path: "p.md", title: id, category, origin: "lesson", appliesTo: "", why: "", sources: [], quote: "", example: null, statusLabel: "In use", isActive: true, created: null };
}

describe("the Code rules tab's bands", () => {
  it("makes one band per note and category, in the rows' order", () => {
    const rows = [rule("GR-1", null, "Naming"), rule("GR-2", null, "Naming"), rule("GR-3", null, "Testing"), rule("RV-1", "PVS", "Naming")];
    const bands = codeRuleBandsOf(rows, ["Naming", "Testing"]);

    assert.deepEqual(bands.map((band) => [band.noteLabel, band.category, band.rows.map((row) => row.id)]), [
      ["Global", "Naming", ["GR-1", "GR-2"]],
      ["Global", "Testing", ["GR-3"]],
      ["PVS", "Naming", ["RV-1"]],
    ]);
  });

  it("colours a category the same in every note", () => {
    const bands = codeRuleBandsOf([rule("GR-1", null, "Testing"), rule("RV-1", "PVS", "Testing")], ["Naming", "Testing"]);

    assert.deepEqual(bands.map((band) => band.color), ["var(--series-2)", "var(--series-2)"]);
  });
});
