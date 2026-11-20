import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { executionTimeOf } from "./executionTime";

const START = "2026-11-18T08:00:00.000Z";
const FINISH = "2026-11-18T10:00:00.000Z";
const ACTIVITY = "2026-11-18T09:30:00.000Z";

describe("executionTimeOf", () => {
  it("shows a running execution's last activity", () => {
    assert.equal(executionTimeOf({ startedAt: START, finishedAt: null, lastActivityAt: ACTIVITY }), ACTIVITY);
  });

  it("shows a running execution's start when it has no runs", () => {
    assert.equal(executionTimeOf({ startedAt: START, finishedAt: null, lastActivityAt: null }), START);
  });

  it("keeps the finish of a finished execution", () => {
    assert.equal(executionTimeOf({ startedAt: START, finishedAt: FINISH, lastActivityAt: null }), FINISH);
  });
});
