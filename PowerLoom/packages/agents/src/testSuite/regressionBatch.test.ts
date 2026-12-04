import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PreviousReport } from "../autotest/models/PreviousReport";
import { reportOf, blockOf, stateOf, taskWith } from "./suiteTestFixtures";
import { suiteIdOf } from "./suiteCaseRefs";

const task = taskWith(blockOf({ mode: "regression" }));

describe("regressionBatch", () => {
  it("replays the Active cases of every feature when none is named, and skips the Draft and the Retired", () => {
    const { batch } = stateOf(task);

    assert.deepEqual(batch.cases.map(suiteIdOf), ["AgentTools/CASE-001", "AgentTools/CASE-004"]);
    assert.equal(batch.skippedDrafts, 1);
    assert.equal(batch.remaining, 0);
  });

  it("takes only the first maxRegressionCasesPerRun and counts the rest as remaining", () => {
    const { batch } = stateOf(task, ["AgentTools-flow"], null, 1);

    assert.deepEqual(batch.cases.map((testCase) => testCase.id), ["CASE-001"]);
    assert.equal(batch.remaining, 1);
  });

  it("leaves out the features the block does not name", () => {
    const { batch } = stateOf(taskWith(blockOf({ mode: "regression", features: ["other"] })));

    assert.deepEqual(batch.cases, []);
  });

  it("leaves out the cases the task's previous regression report has a result for", () => {
    const previous: PreviousReport = { id: "TR-1", report: reportOf({ mode: "regression", suite: { repos: ["AgentTools-flow"], features: ["autotest"], build: "b", remaining: 1, skippedDrafts: 1 }, cases: [{ ref: "CASE-001", title: "Open the list", criterion: "c", steps: ["s"], data: "", expected: "e", state: "planned", blockedBy: null, suiteId: "AgentTools/CASE-001" }], results: [{ case: "Open the list", criterion: "c", verdict: "pass", observed: "ok", artifacts: [], bug: null }] }) };

    const { batch } = stateOf(task, ["AgentTools-flow"], previous);

    assert.deepEqual(batch.cases.map((testCase) => testCase.id), ["CASE-004"]);
  });

  it("starts again from the first case when the previous regression had nothing left", () => {
    const previous: PreviousReport = { id: "TR-1", report: reportOf({ mode: "regression", suite: { repos: [], features: [], build: "b", remaining: 0, skippedDrafts: 0 }, cases: [{ ref: "CASE-001", title: "Open the list", criterion: "c", steps: ["s"], data: "", expected: "e", state: "planned", blockedBy: null, suiteId: "AgentTools/CASE-001" }], results: [{ case: "Open the list", criterion: "c", verdict: "pass", observed: "ok", artifacts: [], bug: null }] }) };

    const { batch } = stateOf(task, ["AgentTools-flow"], previous);

    assert.deepEqual(batch.cases.map((testCase) => testCase.id), ["CASE-001", "CASE-004"]);
  });
});

describe("a Re-run of a regression task", () => {
  it("continues no earlier report: prepareSuite reads none when the task is flagged startOver", async () => {
    const { prepareSuite } = await import("./prepareSuite");
    let asked = false;
    const db = { select: () => ({ from: () => ({ where: () => Object.assign(Promise.resolve([]), { orderBy: () => ({ limit: async () => { asked = true; return []; } }) }) }) }) } as never;

    await prepareSuite({ db, docsRoot: "unused", docsVaultName: "personal" }, { ...task, startOver: true }, ["AgentTools-flow"], 12);
    assert.equal(asked, false);
    await prepareSuite({ db, docsRoot: "unused", docsVaultName: "personal" }, { ...task, startOver: false }, ["AgentTools-flow"], 12);
    assert.equal(asked, true);
  });
});
