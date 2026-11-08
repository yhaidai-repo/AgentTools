import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MAX_RUN_DOTS, progressBarOf, runDotsOf, runDotTitle, stepCardLook, stepCardTone } from "./executionCards";
import type { RunView } from "./views";

function run(runId: number, seconds = 60, outcome: RunView["outcome"] = "success"): RunView {
  return { runId, agent: "a", taskId: "t", taskTitle: "t", nodeId: "n", outcome, error: null, startedAt: "", endedAt: null, resultStatus: null, resultBody: null, resultItemsBody: null, outputs: [], estimate: null, seconds, taskUrl: "", runUrl: `/runs/${runId}` };
}

function runs(count: number): RunView[] {
  return Array.from({ length: count }, (_, index) => run(index + 1));
}

describe("progressBarOf", () => {
  it("fills by the share of finished steps", () => {
    assert.equal(progressBarOf({ status: "running", progress: { done: 1, total: 4 } }).percent, 25);
    assert.equal(progressBarOf({ status: "running", progress: { done: 0, total: 0 } }).percent, 0);
    assert.equal(progressBarOf({ status: "done", progress: { done: 3, total: 3 } }).percent, 100);
  });

  it("runs in the accent while running, ok when done and dims once cancelled or failed", () => {
    const tone = (status: "running" | "done" | "failed" | "cancelled") => progressBarOf({ status, progress: { done: 1, total: 2 } }).tone;

    assert.deepEqual([tone("running"), tone("done"), tone("failed"), tone("cancelled")], ["running", "done", "dim", "dim"]);
  });
});

describe("runDotsOf", () => {
  it("shows every run while there are at most five", () => {
    const dots = runDotsOf(runs(MAX_RUN_DOTS));

    assert.equal(dots.shown.length, 5);
    assert.equal(dots.hidden, 0);
  });

  it("shows the last five runs and counts the earlier ones for +N", () => {
    const dots = runDotsOf(runs(8));

    assert.deepEqual(dots.shown.map((shown) => shown.runId), [4, 5, 6, 7, 8]);
    assert.equal(dots.hidden, 3);
  });

  it("titles a dot with its run, outcome and time", () => {
    assert.equal(runDotTitle(run(19, 132)), "RUN-19 · success · 2m 12s");
  });
});

describe("stepCardLook", () => {
  it("says the step's status and the time its runs took", () => {
    assert.deepEqual(stepCardLook("done", "done", [run(1, 1200), run(2, 101)]), { tone: "done", line: "done · 21m 41s", dimmed: false });
    assert.deepEqual(stepCardLook("in-progress", "running", [run(3, 1088, "running")]), { tone: "running", line: "running · 18m 8s", dimmed: false });
  });

  it("dims a waiting or skipped step", () => {
    assert.deepEqual(stepCardLook(undefined, "running", []), { tone: "pending", line: "waiting", dimmed: true });
    assert.deepEqual(stepCardLook("open", "running", []), { tone: "open", line: "waiting", dimmed: true });
    assert.deepEqual(stepCardLook("skipped", "done", []), { tone: "skipped", line: "skipped", dimmed: true });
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
