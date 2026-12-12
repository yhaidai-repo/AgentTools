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
