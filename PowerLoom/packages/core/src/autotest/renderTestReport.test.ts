import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CaseResult } from "../models/autotest/CaseResult";
import type { TestReport } from "../models/autotest/TestReport";
import { renderTestReport } from "./renderTestReport";

const RESULT: CaseResult = {
  case: "Login",
  criterion: "AC 1",
  verdict: "pass",
  observed: "The form | the badge shows",
  artifacts: ["/recordings/powerloom-run-8238/login/video-1.webm", "/recordings/powerloom-run-8238/login/shots/after.png"],
  bug: null,
};

const REPORT: TestReport = {
  goal: "Prove the login",
  status: "complete",
  summary: "Ran.",
  analysis: [],
  cases: [],
  services: [],
  results: [RESULT, { ...RESULT, case: "Export", verdict: "not_run", artifacts: [] }],
  adoEdits: [],
  nextReason: "Done.",
};

describe("renderTestReport's Recording cell", () => {
  it("lists the file names, as the body the agents read always did", () => {
    const text = renderTestReport(REPORT, []);

    assert.ok(text.includes("| Case | Verdict | Observed | Bug | Recording |\n|---|---|---|---|---|\n| Login | pass | The form / the badge shows |  | video-1.webm, after.png |\n| Export | not_run | The form / the badge shows |  |  |"));
  });

  it("takes the cell from the page when it gives one", () => {
    const text = renderTestReport(REPORT, [], { recordingCell: (result) => `[${result.artifacts.length} files]` });

    assert.ok(text.includes("| Login | pass | The form / the badge shows |  | [2 files] |"));
    assert.ok(text.includes("| Export | not_run | The form / the badge shows |  | [0 files] |"));
  });

  it("changes nothing else with the option", () => {
    const plain = renderTestReport(REPORT, []);
    const linked = renderTestReport(REPORT, [], { recordingCell: (result) => result.artifacts.map((path) => path.split("/").pop()).join(", ") });

    assert.equal(linked, plain);
  });
});

describe("renderTestReport's QA test cases section", () => {
  const PLANNED = { ref: "TC-41883", title: "Login case", criterion: "AC 1", steps: ["Open"], data: "none", expected: "Shown", state: "planned" as const, blockedBy: null, suiteId: "repo/CASE-023" };
  const WITH_CASES: TestReport = {
    ...REPORT,
    cases: [PLANNED],
    results: [{ ...RESULT, case: "Login case" }],
    analysis: [{ kind: "other", about: "TC-39550", detail: "needs a device", evidence: [], resolution: "QA runs it" }],
    adoTestCases: [{ id: 39550, title: "Device case" }, { id: 41883, title: "Login" }],
  };

  it("lists each test case with its cases and verdicts, or why it was not run, and counts them in the status", () => {
    const text = renderTestReport(WITH_CASES, []);

    assert.ok(text.includes("**Status:** complete · 1 of 2 QA test cases run"));
    assert.ok(text.includes("## QA test cases\n\n- TC-39550 Device case: not run: needs a device\n- TC-41883 Login: CASE-023 pass"));
  });

  it("does not count a case that is blocked or not run", () => {
    const text = renderTestReport({ ...WITH_CASES, results: [{ ...RESULT, case: "Login case", verdict: "blocked" }] }, []);

    assert.ok(text.includes("0 of 2 QA test cases run"));
    assert.ok(text.includes("- TC-41883 Login: CASE-023 blocked"));
  });

  it("adds nothing for a report without saved test cases", () => {
    const text = renderTestReport(REPORT, []);

    assert.ok(text.startsWith("**Goal:** Prove the login\n\n**Status:** complete\n\nRan."));
    assert.ok(!text.includes("QA test cases"));
  });
});
