import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { NOT_FAILED_OUTCOMES, STOPPED_OUTCOMES, USAGE_LIMIT_OUTCOME, USER_STOP_OUTCOME, isFailedOutcome, isStoppedOutcome } from "./runs";

describe("run outcomes that count as failures", () => {
  it("counts a run the user stopped as stopped, not failed, like a budget stop", () => {
    assert.equal(USER_STOP_OUTCOME, "aborted");
    assert.equal(USAGE_LIMIT_OUTCOME, "rate-limited");
    assert.deepEqual(STOPPED_OUTCOMES, ["budget-exceeded", "aborted", "rate-limited"]);
    assert.equal(isStoppedOutcome("aborted"), true);
    assert.equal(isStoppedOutcome("budget-exceeded"), true);
    assert.equal(isFailedOutcome("aborted"), false);
    assert.equal(isFailedOutcome("budget-exceeded"), false);
  });

  it("counts a run a usage limit stopped as stopped, not failed: its task waits for the reset", () => {
    assert.equal(isStoppedOutcome("rate-limited"), true);
    assert.equal(isFailedOutcome("rate-limited"), false);
  });

  it("leaves the stops out of the failure counts and lists, which filter on NOT_FAILED_OUTCOMES", () => {
    assert.deepEqual(NOT_FAILED_OUTCOMES, ["success", "no-op", "running", "budget-exceeded", "aborted", "rate-limited"]);
  });

  it("counts every other ending as a failure", () => {
    for (const outcome of ["failed", "gate-rejected", "timeout", "max-turns"]) {
      assert.equal(isFailedOutcome(outcome), true, outcome);
      assert.equal(isStoppedOutcome(outcome), false, outcome);
    }
  });
});
