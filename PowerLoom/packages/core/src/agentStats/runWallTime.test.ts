import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { runWallMs, sumWallMs } from "./runWallTime";

const HOUR_MS = 3_600_000;
const START = new Date("2026-12-01T08:00:00Z");
const NOW = new Date("2026-12-01T12:00:00Z");

describe("a run's wall-clock time", () => {
  it("runs from its start to its end", () => {
    const run = { startedAt: START, endedAt: new Date(START.getTime() + 2 * HOUR_MS) };

    assert.equal(runWallMs(run, NOW), 2 * HOUR_MS);
  });

  it("counts a run that still goes to now", () => {
    assert.equal(runWallMs({ startedAt: START, endedAt: null }, NOW), 4 * HOUR_MS);
  });

  it("clamps a run that ended before it started to nothing", () => {
    assert.equal(runWallMs({ startedAt: NOW, endedAt: START }, NOW), 0);
  });

  it("adds runs that overlap twice and gives nothing for no runs", () => {
    const first = { startedAt: START, endedAt: new Date(START.getTime() + 2 * HOUR_MS) };
    const second = { startedAt: new Date(START.getTime() + HOUR_MS), endedAt: new Date(START.getTime() + 3 * HOUR_MS) };

    assert.equal(sumWallMs([first, second], NOW), 4 * HOUR_MS);
    assert.equal(sumWallMs([], NOW), 0);
  });
});
