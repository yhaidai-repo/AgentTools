import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { minimumGapMinutes } from "./cronSpacing";

// Mon 2026-11-30 00:00 UTC: the year starts here, as the server's starts at its now.
const FROM = new Date("2026-11-30T00:00:00Z");
const DAY = 1440;

describe("minimumGapMinutes", () => {
  it("is the least time between two runs of a day", () => {
    assert.equal(minimumGapMinutes("* * * * *", FROM), 1);
    assert.equal(minimumGapMinutes("*/10 * * * *", FROM), 10);
    assert.equal(minimumGapMinutes("0,5 9 * * *", FROM), 5);
    assert.equal(minimumGapMinutes("0 9-11 * * *", FROM), 60);
    assert.equal(minimumGapMinutes("0 */6 * * *", FROM), 360);
    assert.equal(minimumGapMinutes("30 9/6 * * *", FROM), 360);
    assert.equal(minimumGapMinutes("10-20/5 * * * *", FROM), 5);
  });

  it("counts the night between the last run of a day and the first of the next, for a cron that runs every day", () => {
    assert.equal(minimumGapMinutes("55 23 * * *", FROM), DAY);
    assert.equal(minimumGapMinutes("55,5 23,0 * * *", FROM), 10);
  });

  it("walks the days a cron runs on: a run on Monday night and one on Tuesday morning are close", () => {
    assert.equal(minimumGapMinutes("0,55 0,23 * * 1-5", FROM), 5);
    assert.equal(minimumGapMinutes("55 23 * * 1-5", FROM), DAY);
    assert.equal(minimumGapMinutes("0,5 9 * * 1", FROM), 5);
    assert.equal(minimumGapMinutes("0 9 * * 1-5", FROM), DAY);
    assert.equal(minimumGapMinutes("55 23,0 * * SUN", FROM), 1380);
  });

  it("takes the closer of the two: runs of one day, or the night to the next day it runs on", () => {
    assert.equal(minimumGapMinutes("*/2 * * * *", FROM), 2);
    assert.equal(minimumGapMinutes("0 */6 * * 1,4", FROM), 360);
    assert.equal(minimumGapMinutes("0 9 * * 1,4", FROM), 3 * DAY);
    assert.equal(minimumGapMinutes("50 0,23 * * 1,2", FROM), 60);
  });

  it("counts the whole first day, so the answer does not change with the time of day", () => {
    assert.equal(minimumGapMinutes("0,5 9 30 11 *", new Date("2026-11-30T12:00:00Z")), 5);
  });

  it("reads the day of month, the month and the day of week together, as the server does", () => {
    assert.equal(minimumGapMinutes("0 9 1 * *", FROM), 28 * DAY);
    assert.equal(minimumGapMinutes("0 0 13 * 5", FROM), Infinity);
    assert.equal(minimumGapMinutes("0 0 1 1 *", FROM), Infinity);
    assert.equal(minimumGapMinutes("0 0 1,2 JAN,feb *", FROM), DAY);
    assert.equal(minimumGapMinutes("0 9 * * 0,7", FROM), 7 * DAY);
  });

  it("is unknown for what it cannot read, which the server judges", () => {
    assert.equal(minimumGapMinutes("60 * * * *", FROM), null);
    assert.equal(minimumGapMinutes("*/0 * * * *", FROM), null);
    assert.equal(minimumGapMinutes("0 MON * * *", FROM), null);
    assert.equal(minimumGapMinutes("0 9 L * *", FROM), null);
    assert.equal(minimumGapMinutes("0 9", FROM), null);
  });

  it("agrees with the server about the crons it probes: closer than 15 minutes, or not", () => {
    const refused = ["* * * * *", "*/5 * * * *", "0,10 * * * *", "0,55 0,23 * * 1-5", "0,55 23,0 * * 1-5", "0,5 9 * * 1", "55,5 23,0 * * *", "0,14 9 1 * *"];
    const kept = ["*/15 * * * *", "0,15 9 * * 1-5", "55 23 * * 1-5", "55 23,0 * * SUN", "0 9 1 * *", "0 0 13 * 5", "0 0 30 2 *", "0 9-11 * * MON-FRI"];
    const closer = (cron: string) => (minimumGapMinutes(cron, FROM) ?? Infinity) < 15;

    assert.deepEqual(refused.filter((cron) => !closer(cron)), []);
    assert.deepEqual(kept.filter(closer), []);
  });
});
