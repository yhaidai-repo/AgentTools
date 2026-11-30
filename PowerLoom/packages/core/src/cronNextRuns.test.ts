import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { nextRuns } from "./cronNextRuns";

const iso = (runs: Date[]) => runs.map((run) => run.toISOString());

// Mon 2026-11-30 12:00 UTC.
const NOW = new Date("2026-11-30T12:00:00Z");

describe("nextRuns", () => {
  it("reads a daily time on the zone's wall clock", () => {
    assert.deepEqual(iso(nextRuns("0 9 * * *", NOW, "Asia/Bangkok", 2)), ["2026-12-01T02:00:00.000Z", "2026-12-02T02:00:00.000Z"]);
    assert.deepEqual(iso(nextRuns("0 9 * * *", NOW, "UTC", 1)), ["2026-12-01T09:00:00.000Z"]);
  });

  it("lists every run of an hours schedule: from 09:00 every 4 hours is 09, 13, 17 and 21, then the next morning", () => {
    assert.deepEqual(iso(nextRuns("0 9/4 * * *", new Date("2026-11-30T08:00:00Z"), "UTC", 6)), [
      "2026-11-30T09:00:00.000Z",
      "2026-11-30T13:00:00.000Z",
      "2026-11-30T17:00:00.000Z",
      "2026-11-30T21:00:00.000Z",
      "2026-12-01T09:00:00.000Z",
      "2026-12-01T13:00:00.000Z",
    ]);
  });

  it("takes only a time after the moment given, never the moment itself", () => {
    assert.deepEqual(iso(nextRuns("0 12 * * *", NOW, "UTC", 1)), ["2026-12-01T12:00:00.000Z"]);
    assert.deepEqual(iso(nextRuns("*/30 * * * *", NOW, "UTC", 2)), ["2026-11-30T12:30:00.000Z", "2026-11-30T13:00:00.000Z"]);
  });

  it("skips the days a schedule doesn't run on", () => {
    const friday = new Date("2026-12-04T10:00:00Z");

    assert.deepEqual(iso(nextRuns("0 9 * * 1-5", friday, "UTC", 2)), ["2026-12-07T09:00:00.000Z", "2026-12-08T09:00:00.000Z"]);
    assert.deepEqual(iso(nextRuns("0 9 * * 2", NOW, "UTC", 1)), ["2026-12-01T09:00:00.000Z"]);
  });

  it("starts from the zone's own day: it is already Tuesday in Bangkok when it is Monday evening in UTC", () => {
    const mondayEvening = new Date("2026-11-30T20:00:00Z");

    assert.deepEqual(iso(nextRuns("0 9 * * 2", mondayEvening, "Asia/Bangkok", 1)), ["2026-12-01T02:00:00.000Z"]);
    assert.deepEqual(iso(nextRuns("0 9 * * 1", mondayEvening, "Asia/Bangkok", 1)), ["2026-12-07T02:00:00.000Z"]);
  });

  it("follows daylight saving: 09:00 in New York is 14:00 UTC in winter and 13:00 UTC in summer", () => {
    assert.deepEqual(iso(nextRuns("0 9 * * *", NOW, "America/New_York", 1)), ["2026-11-30T14:00:00.000Z"]);
    assert.deepEqual(iso(nextRuns("0 9 * * *", new Date("2027-06-01T00:00:00Z"), "America/New_York", 1)), ["2027-06-01T13:00:00.000Z"]);
  });

  it("keeps the wall time across the night the clocks go forward in New York", () => {
    assert.deepEqual(iso(nextRuns("0 9 * * *", new Date("2027-03-13T00:00:00Z"), "America/New_York", 3)), ["2027-03-13T14:00:00.000Z", "2027-03-14T13:00:00.000Z", "2027-03-15T13:00:00.000Z"]);
  });

  it("finds a run months away, and none for a cron that never runs", () => {
    assert.deepEqual(iso(nextRuns("0 0 1 1 *", NOW, "UTC", 1)), ["2027-01-01T00:00:00.000Z"]);
    assert.deepEqual(nextRuns("0 0 31 2 *", NOW, "UTC", 1), []);
  });

  it("is empty for a cron or a zone it can't read", () => {
    assert.deepEqual(nextRuns("not a cron", NOW, "UTC", 1), []);
    assert.deepEqual(nextRuns("0 9 * * *", NOW, "Mars/Olympus", 1), []);
    assert.deepEqual(nextRuns("0 9 * * *", NOW, "UTC", 0), []);
  });
});
