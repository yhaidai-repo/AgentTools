import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { P1_NOTE, P1_VERSIONS } from "./p1NoteFixture";
import { parseTestCaseFile, parseTestCases } from "./testCaseRegister";
import { testCaseVersion } from "./testCaseVersion";

const PATH = "test-cases/AgentTools/autotest.md";

describe("parseTestCaseFile", () => {
  const file = parseTestCaseFile(P1_NOTE, PATH);

  it("reads the frontmatter the API writes: repo key, feature, quoted feature notes", () => {
    assert.equal(file.repo, "AgentTools");
    assert.equal(file.feature, "autotest");
    assert.deepEqual(file.featureNotes, ["adoa/autotest/note.md"]);
    assert.equal(file.title, "Test cases – AgentTools · autotest");
    assert.deepEqual(file.cases.map((testCase) => testCase.id), ["CASE-001", "CASE-002", "CASE-003"]);
  });

  it("reads an active case with its fields, steps, last result and identity", () => {
    const [first] = file.cases;

    assert.equal(first.status, "Active");
    assert.equal(first.origin, "agent");
    assert.equal(first.createdOn, "2026-12-03");
    assert.equal(first.criterion, "The list opens");
    assert.equal(first.source, "[[feature-note]] § List");
    assert.equal(first.data, "");
    assert.deepEqual(first.steps, ["Open Reviews", "Click Test cases"]);
    assert.equal(first.expected, "the list shows");
    assert.equal(first.identity, "3f2a9c1d07e4");
    assert.deepEqual(first.lastResult, { verdict: "pass", date: "2026-12-04", build: "build 1.2 · x", runId: "RUN-9120", bug: "B-77" });
    assert.equal(first.retirement, null);
  });

  it("reads Updated with nested parentheses, data, and no last result as none", () => {
    const second = file.cases[1];

    assert.equal(second.origin, "hand");
    assert.equal(second.updatedOn, "2026-12-05");
    assert.equal(second.updateReason, "expected follows OQ-052 (see note)");
    assert.equal(second.data, "demo vault");
    assert.equal(second.lastResult, null);
    assert.equal(second.identity, null);
  });

  it("reads a case replaced by another as retired, with its reason", () => {
    const third = file.cases[2];

    assert.equal(third.status, "Retired");
    assert.deepEqual(third.retirement, { date: "2026-12-06", reason: "feature removed", replacedBy: "CASE-002" });
  });

  it("gives every case the version the API computes, also for a note with CRLF line endings", () => {
    const crlf = parseTestCaseFile(P1_NOTE.replaceAll("\n", "\r\n"), PATH);

    assert.deepEqual(Object.fromEntries(file.cases.map((testCase) => [testCase.id, testCase.version])), P1_VERSIONS);
    assert.deepEqual(Object.fromEntries(crlf.cases.map((testCase) => [testCase.id, testCase.version])), P1_VERSIONS);
    assert.deepEqual(crlf.cases[0].steps, ["Open Reviews", "Click Test cases"]);
    assert.equal(crlf.cases[0].lastResult?.bug, "B-77");
  });
});

describe("testCaseVersion", () => {
  it("ignores a new last result and the marker, and sees any other edit", () => {
    const record = "### CASE-001 Open the list\n> **Active** · agent · Created: 2026-12-03\n- Criterion: The list opens\n- Expected: shows";
    const run = `${record}\n- Last result: pass · 2026-12-04 · b · RUN-1\n<!-- powerloom-case:3f2a9c1d07e4 -->`;

    assert.equal(testCaseVersion(run), testCaseVersion(record));
    assert.notEqual(testCaseVersion(record.replace("shows", "opens")), testCaseVersion(record));
    assert.match(testCaseVersion(record), /^[0-9a-f]{12}$/);
  });
});

describe("parseTestCases", () => {
  it("reads a hand-written case without a status line as Active, hand", () => {
    const [testCase] = parseTestCases("### CASE-004 Hand case\n- Criterion: c\n- Steps:\n  1. one\n- Expected: e\n", PATH);

    assert.equal(testCase.status, "Active");
    assert.equal(testCase.origin, "hand");
    assert.equal(testCase.number, 4);
  });

  it("reads [RESOLVED] in the heading, or any status but Draft and Active, as retired", () => {
    const note = "### [RESOLVED] CASE-001 Old\n> **Active** · hand · Created: 2026-01-01\n\n### CASE-002 Other\n> **Closed** · hand · Created: 2026-01-01\n\n### CASE-003 Planned\n> **Draft** · agent · Created: 2026-01-01\n";
    const cases = parseTestCases(note, PATH);

    assert.deepEqual(cases.map((testCase) => testCase.status), ["Retired", "Retired", "Draft"]);
    assert.deepEqual(cases[0].retirement, { date: null, reason: "", replacedBy: null });
  });

  it("reads a plain retirement, and ignores a heading inside a fenced block", () => {
    const note = "### CASE-001 A\n> **Retired** · agent · Created: 2026-01-01 · retired (2026-02-01)\n- Retired: gone\n```md\n### CASE-009 not a case\n```\n";
    const cases = parseTestCases(note, PATH);

    assert.equal(cases.length, 1);
    assert.deepEqual(cases[0].retirement, { date: "2026-02-01", reason: "gone", replacedBy: null });
  });

  it("ends a record at the next heading of any of the first three levels", () => {
    const [testCase] = parseTestCases("### CASE-001 A\n- Criterion: c\n## Another section\nnot part of the case\n", PATH);

    assert.equal(testCase.text, "### CASE-001 A\n- Criterion: c");
  });
});
