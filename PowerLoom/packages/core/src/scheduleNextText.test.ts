import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { scheduleNextText } from "./scheduleNextText";

// Mon 2026-11-30 12:00 UTC = 19:00 in Bangkok.
const NOW = new Date("2026-11-30T12:00:00Z");

describe("scheduleNextText", () => {
  it("says when a schedule read in another zone runs next, on the viewer's clock", () => {
    assert.equal(scheduleNextText("0 6 * * *", "UTC", 1, "Asia/Bangkok", NOW), "Next: Tue 13:00 (your time)");
    assert.equal(scheduleNextText("0 9 * * *", "Asia/Bangkok", 1, "Asia/Bangkok", NOW), "Next: Tue 09:00 (your time)");
  });

  it("reads a schedule kept before zones in UTC", () => {
    assert.equal(scheduleNextText("0 6 * * *", null, 1, "UTC", NOW), "Next: Tue 06:00 (your time)");
  });

  it("lists the hours of an every-4-hours schedule, so it is plain it runs at 09, 13, 17 and 21", () => {
    assert.equal(scheduleNextText("0 9/4 * * *", "UTC", 3, "UTC", NOW), "Next: Mon 13:00, 17:00, 21:00 (your time)");
  });

  it("is empty for a cron it can't read", () => {
    assert.equal(scheduleNextText("often", "UTC", 1, "UTC", NOW), "");
  });
});
