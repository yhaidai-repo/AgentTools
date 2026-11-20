import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { activityTimeOf } from "./taskActivityTime";

const UPDATED = "2026-11-18T08:00:00.000Z";
const LAST_RUN = "2026-11-18T09:30:00.000Z";

describe("activityTimeOf", () => {
  it("shows an in-progress task's last run activity", () => {
    assert.equal(activityTimeOf({ status: "in-progress", updatedAt: UPDATED, lastRunAt: LAST_RUN }), LAST_RUN);
  });

  it("falls back to the update time for an in-progress task without runs", () => {
    assert.equal(activityTimeOf({ status: "in-progress", updatedAt: UPDATED, lastRunAt: null }), UPDATED);
    assert.equal(activityTimeOf({ status: "in-progress", updatedAt: UPDATED }), UPDATED);
  });

  it("keeps the update time of every other task", () => {
    assert.equal(activityTimeOf({ status: "done", updatedAt: UPDATED, lastRunAt: LAST_RUN }), UPDATED);
  });
});
