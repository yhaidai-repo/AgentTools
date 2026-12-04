import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { TestCase, TestCaseFile } from "@powerloom/core";
import type { RepoTestCaseFile } from "@/models/RepoTestCaseFile";
import { filterTestCaseFiles, testCaseFeatureInfoOf, testCaseFilterOf, testCaseRowsOf } from "./testCaseRows";

function testCase(id: string, extra: Partial<TestCase> = {}): TestCase {
  return {
    id, number: Number(id.slice(5)), repo: "Tools", feature: "login", path: "test-cases/Tools/login.md", title: `title ${id}`, status: "Active", origin: "agent", createdOn: null, updatedOn: null, updateReason: null,
    criterion: "a user signs in", source: "PBI-1", data: "", steps: ["open"], expected: "signed in", lastResult: null, retirement: null, identity: null, version: "abc", text: "", ...extra,
  };
}

function entry(repoName: string, feature: string, cases: TestCase[], featureNotes: string[] = []): RepoTestCaseFile {
  const file: TestCaseFile = { path: `test-cases/Tools/${feature}.md`, repo: "Tools", feature, title: feature, featureNotes, cases: cases.map((item) => ({ ...item, feature })) };

  return { repoName, file };
}

const passed = { verdict: "pass", date: "2026-12-01", build: "abc123", runId: "RUN-7", bug: null } as const;

describe("the Test cases tab's rows", () => {
  const files = [entry("PowerLoom", "login", [testCase("CASE-001", { lastResult: passed }), testCase("CASE-002")]), entry("Api", "billing", [testCase("CASE-003", { status: "Retired" })])];

  it("orders by repo name, then feature, and shows the last result apart from its verdict", () => {
    const rows = testCaseRowsOf(files);

    assert.deepEqual(rows.map((row) => row.key), ["Api/CASE-003", "PowerLoom/CASE-001", "PowerLoom/CASE-002"]);
    assert.equal(rows[1].verdict, "pass");
    assert.equal(rows[1].resultDetail, "2026-12-01 build abc123 RUN-7");
    assert.equal(rows[2].verdict, null);
  });

  it("falls back to all for an unknown repo, feature or result", () => {
    assert.deepEqual(testCaseFilterOf({ repo: "Nope", feature: "x", result: "weird" }, files), { repo: "all", feature: "all", result: "all", search: "" });
    assert.deepEqual(testCaseFilterOf({ repo: "Api", feature: "login", q: " bill " }, files), { repo: "Api", feature: "all", result: "all", search: "bill" });
  });

  it("narrows by result and search and drops notes left empty", () => {
    const filter = { repo: "all", feature: "all", result: "pass", search: "" } as const;
    const narrowed = filterTestCaseFiles(files, filter);

    assert.deepEqual(narrowed.map((item) => item.file.cases.map((c) => c.id)), [["CASE-001"]]);
    assert.equal(filterTestCaseFiles(files, { ...filter, result: "never", search: "title case-003" }).length, 1);
  });

  it("counts a feature's Active cases and keeps an empty feature_notes list", () => {
    const info = testCaseFeatureInfoOf(files);

    assert.deepEqual(info.map((item) => [item.repo, item.feature, item.active, item.featureNotes]), [["PowerLoom", "login", 2, []], ["Api", "billing", 0, []]]);
  });

  it("says when a case was retired or changed", () => {
    const retired = testCaseRowsOf([entry("Api", "billing", [testCase("CASE-004", { status: "Retired", retirement: { date: "2026-12-02", reason: "gone", replacedBy: "CASE-005" } }), testCase("CASE-006", { updatedOn: "2026-12-03", updateReason: "approved" })])]);

    assert.equal(retired[0].history, "Replaced by CASE-005 · 2026-12-02 · gone");
    assert.equal(retired[1].history, "Updated 2026-12-03 · approved");
  });
});
