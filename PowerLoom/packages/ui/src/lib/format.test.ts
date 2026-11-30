import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatBytes, formatDuration, formatEstimatedRuns, formatUsd, formatUsdCell, upperFirst } from "./format";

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

describe("formatBytes", () => {
  it("uses the largest unit a size reaches", () => {
    assert.equal(formatBytes(512), "512 B");
    assert.equal(formatBytes(2048), "2 KB");
    assert.equal(formatBytes(1.5 * 1024 * 1024), "1.5 MB");
    assert.equal(formatBytes(1.2 * 1024 * 1024 * 1024), "1.2 GB");
  });
});

describe("formatUsd", () => {
  it("shows a sum that includes a run counted at its token cost as an estimate, not as unknown", () => {
    assert.equal(formatUsd(0.346, false), "≈ $0.35 (estimated)");
    assert.equal(formatUsd(0.004, false), "≈ <$0.01 (estimated)");
    assert.equal(formatUsd(0.346), "$0.35");
    assert.equal(formatUsd(null), "Unknown");
    assert.equal(formatUsd(null, false), "Unknown");
  });

  it("says how many runs a total estimates", () => {
    assert.equal(formatEstimatedRuns(1), "1 run estimated");
    assert.equal(formatEstimatedRuns(3), "3 runs estimated");
  });
});

describe("formatUsdCell", () => {
  it("marks an estimated cost with only a leading approximately sign, which the tooltip explains", () => {
    assert.equal(formatUsdCell(16.77, false), "≈ $16.77");
    assert.equal(formatUsdCell(0.346, false), "≈ $0.35");
  });

  it("reads like formatUsd when nothing is estimated or unknown", () => {
    assert.equal(formatUsdCell(16.77), "$16.77");
    assert.equal(formatUsdCell(null, false), "Unknown");
  });
});

describe("upperFirst", () => {
  it("capitalises the first letter only", () => {
    assert.equal(upperFirst("aborted"), "Aborted");
    assert.equal(upperFirst("budget exceeded"), "Budget exceeded");
    assert.equal(upperFirst(""), "");
  });
});
