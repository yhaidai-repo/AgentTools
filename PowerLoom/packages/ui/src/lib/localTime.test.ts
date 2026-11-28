import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { restoreZone } from "../testing/restoreZone";
import { nextUtcTime, timeText } from "./localTime";

// 22:30 UTC is already the next day in Bangkok.
const moment = new Date("2026-11-30T22:30:05Z");

describe("timeText before the page runs in the browser", () => {
  it("reads in UTC and says so", () => {
    assert.equal(timeText(moment, "date-time", false), "2026-11-30 22:30 UTC");
    assert.equal(timeText(moment, "time", false), "22:30:05 UTC");
    assert.equal(timeText(moment, "clock", false), "22:30 UTC");
    assert.equal(timeText(moment, "planned", false), "Mon 30 Nov, 22:30 UTC");
  });
});

describe("timeText in the browser", () => {
  const zoneBefore = process.env.TZ;
  const zone = "Asia/Bangkok";

  before(() => {
    process.env.TZ = zone;
  });

  after(() => {
    restoreZone(zoneBefore);
  });

  it("reads in the browser's zone and the viewer's locale", () => {
    assert.equal(timeText(moment, "date-time", true), moment.toLocaleString(undefined, { timeZone: zone }));
    assert.equal(timeText(moment, "time", true), moment.toLocaleTimeString(undefined, { timeZone: zone }));
    assert.equal(timeText(moment, "clock", true), "05:30");
    assert.equal(timeText(moment, "planned", true), "Tue 1 Dec, 05:30");
  });
});

describe("nextUtcTime", () => {
  it("is later the same day, or the next day once the time has passed", () => {
    assert.equal(nextUtcTime(23, 0, moment).toISOString(), "2026-11-30T23:00:00.000Z");
    assert.equal(nextUtcTime(3, 0, moment).toISOString(), "2026-12-01T03:00:00.000Z");
    assert.equal(nextUtcTime(0, 0, new Date("2026-11-30T00:00:00Z")).toISOString(), "2026-12-01T00:00:00.000Z");
  });
});
