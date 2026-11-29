import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { minimumGapMinutes } from "./cronSpacing";

describe("minimumGapMinutes", () => {
  it("is the least time between two runs of a day", () => {
    assert.equal(minimumGapMinutes("* * * * *"), 1);
    assert.equal(minimumGapMinutes("*/10 * * * *"), 10);
    assert.equal(minimumGapMinutes("0,5 9 * * *"), 5);
    assert.equal(minimumGapMinutes("0 9-11 * * *"), 60);
    assert.equal(minimumGapMinutes("0 */6 * * *"), 360);
    assert.equal(minimumGapMinutes("30 9/6 * * *"), 360);
    assert.equal(minimumGapMinutes("10-20/5 * * * *"), 5);
  });

  it("counts the night between the last run of a day and the first of the next, for a cron that runs every day", () => {
    assert.equal(minimumGapMinutes("55 23 * * *"), 1440);
    assert.equal(minimumGapMinutes("55,5 23,0 * * *"), 10);
  });

  it("leaves one run a day, or on chosen days, as far apart as a day", () => {
    assert.equal(minimumGapMinutes("0 9 * * 1-5"), Infinity);
    assert.equal(minimumGapMinutes("0 9 1 * *"), Infinity);
  });

  it("is unknown for what it cannot read, which the server judges", () => {
    assert.equal(minimumGapMinutes("60 * * * *"), null);
    assert.equal(minimumGapMinutes("*/0 * * * *"), null);
    assert.equal(minimumGapMinutes("0 MON * * *"), null);
    assert.equal(minimumGapMinutes("0 9"), null);
  });
});
