import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ResultSet } from "@powerloom/core/src/models/ResultSet";
import type { ResultVersion } from "@powerloom/core/src/models/ResultVersion";
import { areAllRunVersions, selectedRun, versionOfRun } from "./runTabs";
import type { RunView } from "./views";

function run(runId: number): RunView {
  return { runId, parentRunId: null, askedByRunId: null, isLiveSession: false, agent: "a", taskId: "T-1", taskTitle: "T-1", nodeId: null, outcome: "success", error: null, startedAt: "", endedAt: null, resultStatus: null, resultBody: null, resultItemsBody: null, outputs: [], estimate: null, seconds: 0, taskUrl: "", runUrl: "" };
}

function version(id: string, runId: number | null, kind: ResultVersion["kind"] = "run"): ResultVersion {
  return { kind, id, label: `v${id}`, runId, agent: "a", at: new Date(0), status: null };
}

function set(versions: ResultVersion[]): ResultSet {
  return { key: "run", title: "Result", task: null, versions, empty: "" };
}

const runs = [run(1), run(2), run(3)];
const sets = [set([version("10", 1), version("11", 2), version("12", 3)])];

describe("selectedRun", () => {
  it("is the newest run by default", () => {
    assert.equal(selectedRun(runs, sets, undefined).runId, 3);
  });

  it("is the run that wrote the version ?v= names", () => {
    assert.equal(selectedRun(runs, sets, "run-11").runId, 2);
  });

  it("is the newest run when ?v= names no version of the card", () => {
    assert.equal(selectedRun(runs, sets, "run-99").runId, 3);
  });

  it("is the newest run when the named version has no run", () => {
    assert.equal(selectedRun(runs, [set([version("20", null, "item")])], "item-20").runId, 3);
  });
});

describe("versionOfRun", () => {
  it("is the version the run wrote, none when it wrote nothing", () => {
    assert.equal(versionOfRun(sets, 2)?.id, "11");
    assert.equal(versionOfRun(sets, 4), undefined);
  });
});

describe("areAllRunVersions", () => {
  it("is true when every version was written by one of the runs", () => {
    assert.equal(areAllRunVersions(runs, sets), true);
  });

  it("is false when a version was not written by a run, such as an edited result", () => {
    assert.equal(areAllRunVersions(runs, [...sets, set([version("20", null, "item")])]), false);
  });
});
