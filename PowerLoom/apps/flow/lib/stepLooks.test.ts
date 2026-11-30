import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { executionProgress, isStepUnstarted, notCountedNote, progressPercent, runTone, stepTone } from "./stepLooks";

describe("runTone", () => {
  it("colours a run a usage limit stopped as open (it starts again after the reset), not failed", () => {
    assert.equal(runTone("rate-limited"), "open");
    assert.equal(runTone("failed"), "failed");
    assert.equal(runTone("running"), "running");
    assert.equal(runTone("success"), "done");
  });
});

describe("stepTone", () => {
  it("folds the task statuses into the canvas tones", () => {
    assert.equal(stepTone("pending"), "pending");
    assert.equal(stepTone("skipped"), "skipped");
    assert.equal(stepTone("optional-not-called"), "skipped");
    assert.equal(stepTone("open"), "open");
    assert.equal(stepTone("in-progress"), "running");
    assert.equal(stepTone("done"), "done");
    assert.equal(stepTone("answered"), "done");
    assert.equal(stepTone("blocked"), "blocked");
    assert.equal(stepTone("cancelled"), "cancelled");
    assert.equal(stepTone("dismissed"), "cancelled");
    assert.equal(stepTone("something-new"), "open");
  });
});

describe("isStepUnstarted", () => {
  it("is true for a step that waits for an agent and false once an agent works on it or it is settled", () => {
    assert.equal(isStepUnstarted("pending"), true);
    assert.equal(isStepUnstarted("open"), true);
    assert.equal(isStepUnstarted("in-progress"), false);
    assert.equal(isStepUnstarted("done"), false);
    assert.equal(isStepUnstarted("skipped"), false);
  });
});

describe("executionProgress", () => {
  it("counts done steps over the non-skipped ones", () => {
    const steps = [{ status: "done" }, { status: "in-progress" }, { status: "pending" }, { status: "skipped" }, { status: "answered" }] as const;

    assert.deepEqual(executionProgress(steps), { done: 2, total: 4, notCounted: 1 });
    assert.equal(progressPercent({ done: 2, total: 4 }), 50);
  });

  it("counts every step of an execution that skipped none, with nothing set apart", () => {
    assert.deepEqual(executionProgress([{ status: "done" }, { status: "pending" }]), { done: 1, total: 2 });
    assert.equal(notCountedNote({ done: 1, total: 2 }), null);
  });

  it("says how many drawn steps the count leaves out: four nodes drawn, two skipped, is 0 of 2 and '2 skipped'", () => {
    const progress = executionProgress([{ status: "pending" }, { status: "pending" }, { status: "skipped" }, { status: "optional-not-called" }]);

    assert.deepEqual(progress, { done: 0, total: 2, notCounted: 2 });
    assert.equal(notCountedNote(progress), "2 skipped");
  });

  it("leaves out an optional step no caller called, as a skipped one", () => {
    assert.deepEqual(executionProgress([{ status: "done" }, { status: "optional-not-called" }, { status: "pending" }]), { done: 1, total: 2, notCounted: 1 });
    assert.equal(progressPercent({ done: 0, total: 0 }), 0);
  });
});
