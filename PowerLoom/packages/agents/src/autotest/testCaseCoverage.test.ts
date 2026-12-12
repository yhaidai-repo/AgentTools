import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ReadLog } from "../evidence/ReadLog";
import type { AutotestDraft } from "./models/AutotestDraft";
import { createReportTool } from "./reportTool";
import { renderTestReport } from "@powerloom/core";

const RUN_IDS = [41883, 41884, 41885, 41886, 41887, 41888, 39549, 39552];
const NOT_RUN_IDS = [39550, 39551, 39553, 39554, 39607, 39608];
const SAVED = [...RUN_IDS, ...NOT_RUN_IDS].sort((first, second) => first - second).map((id) => ({ id, title: `QA case ${id}` }));
const EVIDENCE = [{ source: "S0", ref: "PBI-37173 test cases", note: "TC-39550 is saved" }];

function caseFor(id: number, index: number) {
  return { ref: `TC-${id}`, title: `Case ${index + 23}`, criterion: "AC 1", steps: ["Open the screen"], data: "none", expected: "It shows", state: "planned" as const };
}

function resultFor(id: number, index: number) {
  return { case: `Case ${index + 23}`, criterion: "AC 1", verdict: "pass" as const, observed: `Matches TC-${id}`, artifacts: [] as string[] };
}

function notRunFinding(id: number) {
  return { kind: "other" as const, about: `TC-${id}`, detail: `TC-${id} needs a device the stack doesn't have`, evidence: EVIDENCE, resolution: "No task is needed: QA runs it by hand" };
}

function reportOf(overrides: object = {}) {
  return {
    goal: "Prove the PBI",
    status: "complete" as const,
    summary: "Eight of QA's cases ran.",
    analysis: [] as ReturnType<typeof notRunFinding>[],
    cases: RUN_IDS.map(caseFor),
    services: [],
    results: RUN_IDS.map(resultFor),
    ado_edits: [] as string[],
    next_reason: "Nothing is left.",
    ...overrides,
  };
}

function toolWith(saved = SAVED) {
  const draft: AutotestDraft = { report: null, tasks: [], captures: [] };

  return { draft, tool: createReportTool(draft, new ReadLog("TC-39550 is saved"), undefined, async () => saved) };
}

describe("write_test_report against the PBI's saved QA test cases (PBI-37173 shape)", () => {
  it("refuses a complete report that names 8 of 14 test cases, listing the other six", async () => {
    const { draft, tool } = toolWith();

    const result = await tool.handler(reportOf());

    assert.equal(result.isError, true);
    assert.match(result.text, /QA test cases missing from the report: TC-39550, TC-39551, TC-39553, TC-39554, TC-39607, TC-39608\./);
    assert.equal(draft.report, null);
  });

  it("accepts the report once the six are named in analysis, and keeps the list", async () => {
    const { draft, tool } = toolWith();

    const result = await tool.handler(reportOf({ analysis: NOT_RUN_IDS.map(notRunFinding) }));

    assert.notEqual(result.isError, true);
    assert.equal(draft.report?.adoTestCases?.length, 14);
  });

  it("never refuses a partial report for it, and still keeps the list", async () => {
    const { draft, tool } = toolWith();

    const result = await tool.handler(reportOf({ status: "partial" }));

    assert.notEqual(result.isError, true);
    assert.equal(draft.report?.adoTestCases?.length, 14);
  });

  it("counts a test case a result names", async () => {
    const { tool } = toolWith([{ id: 39550, title: "QA case 39550" }]);

    const result = await tool.handler(reportOf({ cases: [], results: [{ ...resultFor(1, 0), observed: "Blocked: TC-39550 needs a device" }] }));

    assert.notEqual(result.isError, true);
  });

  it("renders every test case with its cases and verdicts or why it isn't run", async () => {
    const { draft, tool } = toolWith();

    await tool.handler(reportOf({ analysis: NOT_RUN_IDS.map(notRunFinding) }));

    const text = renderTestReport(draft.report!, []);

    assert.match(text, /\*\*Status:\*\* complete · 8 of 14 QA test cases run/);
    assert.match(text, /- TC-41883 QA case 41883: Case 23 pass/);
    assert.match(text, /- TC-39550 QA case 39550: not run: TC-39550 needs a device the stack doesn't have/);
  });
});
