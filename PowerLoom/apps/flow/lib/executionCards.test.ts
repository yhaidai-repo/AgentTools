import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MAX_RUN_DOTS, runDotsOf, runDotTitle, stepCardLook, stepCardTone } from "./executionCards";
import type { RunView } from "./views";

function run(runId: number, seconds = 60, outcome: RunView["outcome"] = "success"): RunView {
  return { runId, parentRunId: null, askedByRunId: null, isLiveSession: false, agent: "a", taskId: "t", taskTitle: "t", nodeId: "n", outcome, error: null, startedAt: "", endedAt: null, resultStatus: null, resultBody: null, resultItemsBody: null, outputs: [], estimate: null, seconds, taskUrl: "", runUrl: `/runs/${runId}` };
}

function runs(count: number): RunView[] {
  return Array.from({ length: count }, (_, index) => run(index + 1));
}

describe("runDotsOf", () => {
  it("shows every run while there are at most three", () => {
    const dots = runDotsOf(runs(MAX_RUN_DOTS));

    assert.equal(dots.shown.length, 3);
    assert.equal(dots.hidden, 0);
  });

  it("shows the last three runs and counts the earlier ones for +N", () => {
    const dots = runDotsOf(runs(8));

    assert.deepEqual(dots.shown.map((shown) => shown.runId), [6, 7, 8]);
    assert.equal(dots.hidden, 5);
  });

  it("titles a dot with its run, outcome and time", () => {
    assert.equal(runDotTitle(run(19, 132)), "RUN-19 · success · 2m 12s");
  });
});

describe("stepCardLook of an optional step nobody called", () => {
  it("reads optional, not called, muted, while the execution runs", () => {
    assert.deepEqual(stepCardLook("optional-not-called", "running", []), { tone: "skipped", line: "optional, not called", dimmed: true });
  });
});

describe("stepCardLook", () => {
  it("says the step's status and the time its runs took", () => {
    assert.deepEqual(stepCardLook("done", "done", [run(1, 1200), run(2, 101)]), { tone: "done", line: "done · 21m 41s", dimmed: false });
    assert.deepEqual(stepCardLook("in-progress", "running", [run(3, 1088, "running")]), { tone: "running", line: "running · 18m 8s", dimmed: false });
  });

  it("dims a step not started, queued or skipped", () => {
    assert.deepEqual(stepCardLook(undefined, "running", []), { tone: "pending", line: "not started", dimmed: true });
    assert.deepEqual(stepCardLook("open", "running", []), { tone: "open", line: "queued", dimmed: true });
    assert.deepEqual(stepCardLook("skipped", "done", []), { tone: "skipped", line: "skipped", dimmed: true });
  });

  it("says a step waits for approval while the execution runs, undimmed", () => {
    assert.deepEqual(stepCardLook("open", "running", [run(1, 143)], true), { tone: "open", line: "waits for approval · 2m 23s", dimmed: false });
    assert.deepEqual(stepCardLook("open", "cancelled", [run(1, 143)], true).line, "skipped · 2m 23s");
  });
});

describe("stepCardTone", () => {
  it("is the step's tone while the execution runs", () => {
    assert.equal(stepCardTone(undefined, "running"), "pending");
    assert.equal(stepCardTone("final", "done"), "done");
    assert.equal(stepCardTone("blocked", "running"), "blocked");
  });

  it("is failed for a cancelled step of an execution that was not cancelled, cancelled when it was", () => {
    assert.equal(stepCardTone("cancelled", "failed"), "failed");
    assert.equal(stepCardTone("cancelled", "cancelled"), "cancelled");
  });

  it("is skipped for a step an execution that is over never started", () => {
    assert.equal(stepCardTone(undefined, "failed"), "skipped");
    assert.equal(stepCardTone("open", "cancelled"), "skipped");
  });
});
