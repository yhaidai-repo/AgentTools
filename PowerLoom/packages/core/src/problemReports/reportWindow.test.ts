import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ReportedRunRow } from "../models/ReportedRunRow";
import { reportWindow } from "./reportWindow";

const NOW = new Date("2026-12-02T12:00:00Z");

function run(startedAt: string, endedAt: string | null): ReportedRunRow {
  return { id: 1, stage: "refinement", outcome: "failed", error: null, startedAt: new Date(startedAt), endedAt: endedAt === null ? null : new Date(endedAt), itemId: null };
}

describe("a problem report's error window", () => {
  it("is the last day when the report names no run", () => {
    const window = reportWindow([], NOW);

    assert.deepEqual(window, { from: new Date("2026-12-01T12:00:00Z"), to: NOW });
  });

  it("spans the reported runs with 15 minutes on both sides", () => {
    const window = reportWindow([run("2026-12-02T08:00:00Z", "2026-12-02T08:30:00Z"), run("2026-12-02T09:00:00Z", "2026-12-02T09:10:00Z")], NOW);

    assert.deepEqual(window, { from: new Date("2026-12-02T07:45:00Z"), to: new Date("2026-12-02T09:25:00Z") });
  });

  it("reaches now for a run that hasn't ended, never beyond", () => {
    const window = reportWindow([run("2026-12-02T11:50:00Z", null)], NOW);

    assert.deepEqual(window, { from: new Date("2026-12-02T11:35:00Z"), to: NOW });
  });
});
