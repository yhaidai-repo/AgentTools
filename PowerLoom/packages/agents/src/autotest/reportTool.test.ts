import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ReadLog } from "../evidence/ReadLog";
import type { AutotestDraft } from "./models/AutotestDraft";
import { emptySuiteState } from "../testSuite/emptySuiteState";
import type { SuiteRunState } from "../testSuite/models/SuiteRunState";
import { blockOf, stateOf, taskWith } from "../testSuite/suiteTestFixtures";
import { createReportTool } from "./reportTool";
import { renderTestReport, resolveNewIds } from "@powerloom/core";

const evidence = [{ source: "S0", ref: "PBI-1 acceptance criteria", note: "AC 2 expects a warning" }];

// S0 is the first message; the evidence quotes it.
function readLogWith(firstMessage: string): ReadLog {
  return new ReadLog(firstMessage);
}

function reportInput(overrides: object = {}) {
  return {
    goal: "Prove the transactions grid shows archived rows",
    status: "partial" as const,
    summary: "Two criteria, one test case; AC 2 has no test case.",
    analysis: [{ kind: "missing_test_case" as const, about: "AC 2", detail: "No test case checks the warning", evidence, resolution: "new:1" }],
    cases: [
      { ref: "TC-1234", title: "Archived rows listed", criterion: "AC 1: archived rows appear greyed", steps: ["Open Transactions", "Filter archived"], data: "facility 42", expected: "Rows greyed", state: "planned" as const },
      { ref: "agent", title: "Warning shown", criterion: "AC 2: a warning appears", steps: ["Archive a row"], data: "none", expected: "Warning banner", state: "blocked" as const, blocked_by: "new:1" },
    ],
    services: [{ name: "pos-web", why: "owns the grid" }],
    results: [] as never[],
    ado_edits: [] as string[],
    next_reason: "The user must add the missing test case.",
    ...overrides,
  };
}

describe("write_test_report", () => {
  it("saves a report whose evidence the run read", async () => {
    const draft: AutotestDraft = { report: null, tasks: [], captures: [] };
    const tool = createReportTool(draft, readLogWith("AC 2 expects a warning"));

    const result = await tool.handler(reportInput());

    assert.match(result.text, /saved \(partial; 2 cases, 1 findings, 0 results\)/);
    assert.equal(draft.report?.cases[1].blockedBy, "new:1");
  });

  it("refuses a blocked case without the task that unblocks it", async () => {
    const draft: AutotestDraft = { report: null, tasks: [], captures: [] };
    const tool = createReportTool(draft, readLogWith("AC 2 expects a warning"));
    const cases = reportInput().cases.map((planned) => ({ ...planned, blocked_by: undefined }));

    const result = await tool.handler(reportInput({ cases }));

    assert.equal(result.isError, true);
    assert.match(result.text, /blocked case "Warning shown" needs blocked_by/);
    assert.equal(draft.report, null);
  });

  it("can save an unexecuted case when neither refinement delegation nor task creation is available", async () => {
    const draft: AutotestDraft = { report: null, tasks: [], captures: [] };
    const tool = createReportTool(draft, readLogWith("AC 2 expects a warning"));
    const planned = { ...reportInput().cases[1], state: "planned" as const, blocked_by: undefined, data: "The required record is missing" };
    const result = await tool.handler(reportInput({
      status: "blocked", cases: [planned],
      analysis: [{ kind: "missing_test_data", about: "AC 2", detail: "The required record is missing", evidence, resolution: "No task tool is available; a person must enable delegation before Re-run" }],
      results: [{ case: planned.title, criterion: planned.criterion, verdict: "not_run", observed: "Missing test data; task creation is unavailable", artifacts: [] }],
      next_reason: "Enable delegation, then Re-run",
    }));

    assert.notEqual(result.isError, true);
    assert.equal(draft.report?.status, "blocked");
    assert.equal(draft.report?.cases[0].blockedBy, null);
    assert.equal(draft.report?.results[0].verdict, "not_run");
  });

  it("refuses evidence from a source the run never read", async () => {
    const draft: AutotestDraft = { report: null, tasks: [], captures: [] };
    const tool = createReportTool(draft, readLogWith("AC 2 expects a warning"));
    const analysis = reportInput().analysis.map((finding) => ({ ...finding, evidence: [{ ...evidence[0], source: "S5" }] }));

    const result = await tool.handler(reportInput({ analysis }));

    assert.equal(result.isError, true);
    assert.equal(draft.report, null);
  });
});

describe("write_test_report for a PBI without saved test cases", () => {
  it("behaves as before: a complete report is saved and carries no test case list", async () => {
    const draft: AutotestDraft = { report: null, tasks: [], captures: [] };
    const tool = createReportTool(draft, readLogWith("AC 2 expects a warning"), undefined, async () => []);

    const result = await tool.handler(reportInput({ status: "complete" }));

    assert.notEqual(result.isError, true);
    assert.equal(draft.report?.adoTestCases, undefined);
  });
});

describe("renderTestReport", () => {
  it("resolves new:<n> to the created task ids and lays out findings and cases", async () => {
    const draft: AutotestDraft = { report: null, tasks: [], captures: [] };

    await createReportTool(draft, readLogWith("AC 2 expects a warning")).handler(reportInput());

    const text = renderTestReport(draft.report!, ["HT-1-003"]);

    assert.match(text, /\*\*missing test case\*\* \(AC 2\): No test case checks the warning → HT-1-003/);
    assert.match(text, /### 2\. Warning shown \(agent\) — blocked by HT-1-003/);
    assert.match(text, /1\. Open Transactions\n2\. Filter archived\nData: facility 42\nExpected: Rows greyed/);
    assert.match(text, /## Services\n\n- pos-web: owns the grid/);
  });

  it("resolves new:<n> inside free text too and leaves unknown numbers alone", () => {
    assert.equal(resolveNewIds("env from new:1; see new:2, then new:12", ["HT-1-003", "Q-1-004"]), "env from HT-1-003; see Q-1-004, then new:12");
  });
});

describe("write_test_report against the repo's test suite", () => {
  const caseInput = { ref: "agent", title: "Warning shown", criterion: "AC 2: a warning appears", steps: ["Archive a row"], data: "none", expected: "Warning banner", state: "planned" as const };

  function reportWith(cases: object[], overrides: object = {}) {
    return reportInput({ analysis: [], cases, ...overrides });
  }

  function toolOn(state: SuiteRunState) {
    const draft: AutotestDraft = { report: null, tasks: [], captures: [] };

    return { draft, tool: createReportTool(draft, readLogWith("AC 2"), state) };
  }

  it("asks a case for its feature and source while the run has a repo, and keeps them", async () => {
    const { draft, tool } = toolOn(stateOf(taskWith(null)));

    const refused = await tool.handler(reportWith([caseInput]));
    const saved = await tool.handler(reportWith([{ ...caseInput, feature: "autotest", source: "PBI-5 AC 2" }]));

    assert.match(refused.text, /case "Warning shown" needs feature and source to be kept in the suite/);
    assert.notEqual(saved.isError, true);
    assert.deepEqual([draft.report?.cases[0].feature, draft.report?.cases[0].source], ["autotest", "PBI-5 AC 2"]);
  });

  it("asks nothing of the suite while the run has no repo", async () => {
    const { tool } = toolOn(emptySuiteState());

    assert.notEqual((await tool.handler(reportWith([caseInput]))).isError, true);
  });

  it("names the repo of a case when the run has several", async () => {
    const { tool } = toolOn(stateOf(taskWith(null), ["AgentTools-flow", "Other"]));

    const refused = await tool.handler(reportWith([{ ...caseInput, feature: "autotest", source: "s" }]));

    assert.match(refused.text, /case "Warning shown" needs repo: one of AgentTools-flow, Other/);
  });

  it("asks a changed saved case for its reason, and refuses a case that is not saved", async () => {
    const { tool } = toolOn(stateOf(taskWith(null)));
    const changed = { ...caseInput, ref: "CASE-001", title: "Open the list", criterion: "The list opens", steps: ["Open Reviews", "Click Test cases"], expected: "the list shows more" };

    assert.match((await tool.handler(reportWith([changed]))).text, /changes CASE-001: give change_reason/);
    assert.notEqual((await tool.handler(reportWith([{ ...changed, change_reason: "a column was added" }]))).isError, true);
    assert.match((await tool.handler(reportWith([{ ...changed, ref: "CASE-077" }]))).text, /CASE-077 is not a saved case of AgentTools-flow/);
    assert.match((await tool.handler(reportWith([{ ...changed, ref: "CASE-003" }]))).text, /CASE-003 is retired/);
  });

  it("takes a saved case as it is saved without a reason", async () => {
    const { tool } = toolOn(stateOf(taskWith(null)));
    const same = { ...caseInput, ref: "CASE-001", title: "Open the list", criterion: "The list opens", steps: ["Open Reviews", "Click Test cases"], expected: "the list shows" };

    assert.notEqual((await tool.handler(reportWith([same]))).isError, true);
  });

  it("accepts the outdated_case finding kind", async () => {
    const { tool } = toolOn(emptySuiteState());
    const analysis = [{ kind: "outdated_case" as const, about: "CASE-001", detail: "The list has a new tab", evidence, resolution: "A person edits the case" }];

    assert.notEqual((await tool.handler(reportWith([caseInput], { analysis }))).isError, true);
  });

  describe("in a regression", () => {
    const state = stateOf(taskWith(blockOf({ mode: "regression" })));
    const batchCase = (ref: string, title: string) => ({ ...caseInput, ref, title });
    const result = (title: string) => ({ case: title, criterion: "c", verdict: "pass" as const, observed: "ok", artifacts: [] as string[] });

    it("takes the batch's cases by their CASE refs, with a result each", async () => {
      const { tool } = toolOn(state);

      const saved = await tool.handler(reportWith([batchCase("CASE-001", "Open the list"), batchCase("CASE-4", "Filter by status")], { results: [result("Open the list"), result("Filter by status")] }));

      assert.notEqual(saved.isError, true);
    });

    it("refuses a plan of its own, a case outside the batch, a change and a second result", async () => {
      const { tool } = toolOn(state);

      assert.match((await tool.handler(reportWith([batchCase("agent", "Mine")]))).text, /replays only the batch's saved cases/);
      assert.match((await tool.handler(reportWith([batchCase("CASE-002", "Draft case")]))).text, /replays only the batch's saved cases/);
      assert.match((await tool.handler(reportWith([{ ...batchCase("CASE-001", "Open the list"), change_reason: "x" }]))).text, /a regression changes no case; report CASE-001 as an outdated_case/);
      assert.match((await tool.handler(reportWith([batchCase("CASE-001", "Open the list")], { results: [result("Open the list"), result("Open the list")] }))).text, /more than one result/);
    });

    it("asks a complete report for a result per case, but not a partial one", async () => {
      const { tool } = toolOn(state);
      const cases = [batchCase("CASE-001", "Open the list")];

      assert.match((await tool.handler(reportWith(cases, { status: "complete" }))).text, /case "Open the list" has no result/);
      assert.notEqual((await tool.handler(reportWith(cases, { status: "partial" }))).isError, true);
    });
  });
});
