import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SprintSummary } from "@/models/SprintSummary";
import { formatDaySpan } from "./format";
import { sprintDays, sprintRunWindow, sprintSpanLabel } from "./sprintSpan";

const SPRINT: SprintSummary = { iterationPath: "ZZ6\\26.4.5", firstDay: "2026-11-30", lastDay: "2026-11-30", days: 1, items: 4, done: 0, effort: null, doneEffort: null };
const CURRENT = { path: "ZZ6\\26.4.5", start: "2026-11-30", finish: "2026-12-13" };

describe("formatDaySpan", () => {
  it("is one day for a sprint snapshotted on one day, not 'Nov 30 – 30'", () => {
    assert.equal(formatDaySpan("2026-11-30", "2026-11-30"), "Nov 30");
  });

  it("keeps the month once inside a month and names both across months", () => {
    assert.equal(formatDaySpan("2026-10-05", "2026-10-16"), "Oct 5 – 16");
    assert.equal(formatDaySpan("2026-11-30", "2026-12-13"), "Nov 30 – Dec 13");
  });
});

describe("sprintSpanLabel", () => {
  it("shows the real dates of the current sprint, not the one day it was snapshotted", () => {
    assert.equal(sprintSpanLabel(SPRINT, CURRENT), "Nov 30 – Dec 13");
  });

  it("shows the snapshot days of a sprint that is not the current one", () => {
    assert.equal(sprintSpanLabel({ ...SPRINT, iterationPath: "ZZ6\\26.4.4", firstDay: "2026-11-16", lastDay: "2026-11-27" }, CURRENT), "Nov 16 – 27");
  });

  it("falls back to the snapshot days for a date ADO doesn't have, and without current dates", () => {
    assert.equal(sprintSpanLabel(SPRINT, { ...CURRENT, finish: null }), "Nov 30");
    assert.equal(sprintSpanLabel(SPRINT, null), "Nov 30");
  });
});

describe("sprintRunWindow", () => {
  it("counts runs from the sprint's first day to the end of its last real day", () => {
    const { from, to } = sprintRunWindow(SPRINT, CURRENT);

    assert.deepEqual([from.toISOString(), to.toISOString()], ["2026-11-30T00:00:00.000Z", "2026-12-14T00:00:00.000Z"]);
  });

  it("does not end at the last snapshot while the sprint's real end is known: a run after it still counts", () => {
    const { to } = sprintRunWindow({ ...SPRINT, lastDay: "2026-12-01" }, CURRENT);

    assert.equal(to.toISOString(), "2026-12-14T00:00:00.000Z");
  });

  it("ends the day after the last snapshot without real dates", () => {
    assert.equal(sprintRunWindow(SPRINT, null).to.toISOString(), "2026-12-01T00:00:00.000Z");
  });
});

describe("sprintDays", () => {
  it("takes the start from ADO and the end from the snapshots when ADO has only a start", () => {
    assert.deepEqual(sprintDays(SPRINT, { ...CURRENT, finish: null }), { first: "2026-11-30", last: "2026-11-30" });
  });
});
