import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { TestCaseRow } from "@/models/TestCaseRow";
import { isFeatureSelectable, testCaseBandsOf } from "./testCaseBands";

function row(repo: string, feature: string, id: string): TestCaseRow {
  return { key: `${repo}/${id}`, id, repo, feature, path: "p.md", title: id, status: "Active", origin: "agent", criterion: "", source: "", data: "", steps: [], expected: "", verdict: null, resultDetail: "", history: "" };
}

describe("the Test cases tab's bands", () => {
  const info = [{ repo: "A", feature: "login", active: 2, featureNotes: ["notes/login.md"] }, { repo: "A", feature: "billing", active: 0, featureNotes: [] }];

  it("makes one band per repo and feature, in the rows' order, with the feature's own facts", () => {
    const bands = testCaseBandsOf([row("A", "billing", "CASE-1"), row("A", "login", "CASE-2"), row("A", "login", "CASE-3")], info, ["billing", "login"]);

    assert.deepEqual(bands.map((band) => [band.feature, band.rows.length, band.activeCount, band.featureNotes]), [["billing", 1, 0, []], ["login", 2, 2, ["notes/login.md"]]]);
    assert.deepEqual(bands.map((band) => band.color), ["var(--series-1)", "var(--series-2)"]);
  });

  it("offers a regression run only for a feature with Active cases", () => {
    const [billing, login] = testCaseBandsOf([row("A", "billing", "CASE-1"), row("A", "login", "CASE-2")], info, ["billing", "login"]);

    assert.equal(isFeatureSelectable(billing), false);
    assert.equal(isFeatureSelectable(login), true);
  });
});
