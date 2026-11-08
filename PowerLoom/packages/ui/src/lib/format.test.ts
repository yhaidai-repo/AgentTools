import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatDuration } from "./format";

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

describe("formatDuration", () => {
  it("keeps seconds, then minutes and seconds, under an hour", () => {
    assert.equal(formatDuration(35 * SECOND), "35s");
    assert.equal(formatDuration(80 * SECOND), "1m 20s");
    assert.equal(formatDuration(59 * MINUTE + 59 * SECOND), "59m 59s");
  });

  it("says hours and minutes from an hour on", () => {
    assert.equal(formatDuration(HOUR), "1h 0m");
    assert.equal(formatDuration(1163 * MINUTE + 33 * SECOND), "19h 23m");
  });

  it("says days and hours from a day on", () => {
    assert.equal(formatDuration(DAY), "1d 0h");
    assert.equal(formatDuration(DAY + 3 * HOUR + 59 * MINUTE), "1d 3h");
  });

  it("rounds to the nearest second before choosing the units", () => {
    assert.equal(formatDuration(HOUR - 400), "1h 0m");
    assert.equal(formatDuration(0), "0s");
  });
});
