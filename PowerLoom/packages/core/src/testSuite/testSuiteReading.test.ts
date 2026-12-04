import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { P1_NOTE } from "./p1NoteFixture";
import { listTestCaseFolders, readTestCaseFiles } from "./readTestCases";
import { lastResultText, renderTestCaseList, renderTestCasesFull } from "./renderTestCases";
import { checkTestSuite } from "./testSuiteCheck";
import { matchingTestCases } from "./testCaseFilter";
import { testSuiteFeatures } from "./testSuiteFeatures";

const OTHER_NOTE = "---\nrepo: AgentTools\nfeature: flow\nfeature_notes: []\n---\n### CASE-004 Open the flow\n> **Draft** · agent · Created: 2026-12-04\n- Criterion: The flow opens\n- Source: [[gone-note]] § x\n- Data: none\n- Steps:\n  1. Open\n- Expected: opens\n- Last result: none\n";

const NOTES: Record<string, string> = {
  "test-cases/AgentTools/autotest.md": P1_NOTE,
  "test-cases/AgentTools/flow.md": OTHER_NOTE,
  "test-cases/AgentTools/_ids": "",
};

const FOLDERS: Record<string, string[]> = {
  "test-cases": ["AgentTools", "_hidden", "other.md"],
  "test-cases/AgentTools": ["flow.md", "autotest.md", "_ids", ".lock"],
};

const read = async (path: string) => NOTES[path] ?? null;
const list = async (folder: string) => FOLDERS[folder] ?? [];

describe("readTestCaseFiles", () => {
  it("reads a repo's notes in file-name order, skipping _ and . files, and finds the folder without regard to case", async () => {
    const files = await readTestCaseFiles(read, list, ["agenttools"]);

    assert.deepEqual(files.map((file) => file.path), ["test-cases/AgentTools/autotest.md", "test-cases/AgentTools/flow.md"]);
  });

  it("narrows to the features asked for, without regard to case, and adds nothing for a key without a folder", async () => {
    assert.deepEqual((await readTestCaseFiles(read, list, ["AgentTools"], ["Flow"])).map((file) => file.feature), ["flow"]);
    assert.deepEqual(await readTestCaseFiles(read, list, ["Unknown"]), []);
  });

  it("reads a key given twice once", async () => {
    assert.equal((await readTestCaseFiles(read, list, ["AgentTools", "agenttools"])).length, 2);
  });

  it("lists the repo folders, not files or _ folders", async () => {
    assert.deepEqual(await listTestCaseFolders(list), ["AgentTools"]);
  });
});

describe("filter, features, rendering", () => {
  it("narrows by status, last result, ids (CASE-4 is CASE-004) and words", async () => {
    const cases = (await readTestCaseFiles(read, list, ["AgentTools"])).flatMap((file) => file.cases);

    assert.deepEqual(matchingTestCases(cases, { statuses: ["Active", "Draft"] }).map((testCase) => testCase.id), ["CASE-001", "CASE-002", "CASE-004"]);
    assert.deepEqual(matchingTestCases(cases, { lastResult: "pass" }).map((testCase) => testCase.id), ["CASE-001"]);
    assert.deepEqual(matchingTestCases(cases, { lastResult: "never", statuses: ["Draft"] }).map((testCase) => testCase.id), ["CASE-004"]);
    assert.deepEqual(matchingTestCases(cases, { ids: ["CASE-4", "2"] }).map((testCase) => testCase.id), ["CASE-002", "CASE-004"]);
    assert.deepEqual(matchingTestCases(cases, { search: "FLOW opens" }).map((testCase) => testCase.id), ["CASE-004"]);
  });

  it("counts a feature's cases by status", async () => {
    const features = testSuiteFeatures(await readTestCaseFiles(read, list, ["AgentTools"]));

    assert.deepEqual(features.map((feature) => [feature.feature, feature.active, feature.draft, feature.retired]), [["autotest", 2, 0, 1], ["flow", 0, 1, 0]]);
  });

  it("renders a list line per case, and the full record with its version", async () => {
    const files = await readTestCaseFiles(read, list, ["AgentTools"]);

    assert.match(renderTestCaseList(files), /- CASE-001 \[Active\] Open the list — The list opens · pass 2026-12-04 build build 1\.2 · x RUN-9120 bug B-77/);
    assert.match(renderTestCasesFull(files), /Version of CASE-001: 4a46048a2099/);
    assert.equal(lastResultText(files[1].cases[0]), "never run");
  });
});

describe("checkTestSuite", () => {
  it("finds duplicate titles and ids, missing sources and feature notes, never-run Active cases and features without notes", async () => {
    const files = await readTestCaseFiles(read, list, ["AgentTools"]);
    const copy = { ...files[1], feature: "copy", path: "test-cases/AgentTools/copy.md", cases: [{ ...files[1].cases[0], title: "Open the FLOW!", path: "test-cases/AgentTools/copy.md" }, { ...files[1].cases[0], id: "CASE-001", number: 1, path: "test-cases/AgentTools/copy.md" }] };
    const exists = (target: string) => target === "feature-note";
    const check = checkTestSuite("AgentTools", [...files, copy], exists);

    assert.deepEqual(check.duplicateTitles, [{ feature: "copy", title: "Open the FLOW!", ids: ["CASE-004", "CASE-001"] }]);
    assert.deepEqual(check.duplicateIds, [{ id: "CASE-001", paths: ["test-cases/AgentTools/autotest.md", "test-cases/AgentTools/copy.md"] }, { id: "CASE-004", paths: ["test-cases/AgentTools/flow.md", "test-cases/AgentTools/copy.md"] }]);
    assert.deepEqual(check.missingSources.map((item) => item.note), ["gone-note", "gone-note", "gone-note"]);
    assert.deepEqual(check.missingFeatureNotes, [{ feature: "autotest", path: "adoa/autotest/note.md" }]);
    assert.deepEqual(check.neverRun.map((item) => item.id), ["CASE-002"]);
    assert.deepEqual(check.featuresWithoutNotes, ["flow", "copy"]);
  });
});
