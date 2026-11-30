import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { nextRunsText } from "./nextRunsText";

// Mon 2026-11-30 12:00 UTC = 19:00 in Bangkok.
const NOW = new Date("2026-11-30T12:00:00Z");
const at = (iso: string) => new Date(iso);

describe("nextRunsText", () => {
  it("names the day and the time on the viewer's clock, and says it is their time", () => {
    assert.equal(nextRunsText([at("2026-12-01T02:00:00Z")], "Asia/Bangkok", NOW), "Next: Tue 09:00 (your time)");
    assert.equal(nextRunsText([at("2026-12-01T09:00:00Z")], "UTC", NOW), "Next: Tue 09:00 (your time)");
  });

  it("lists the runs of one day together, so an every-4-hours schedule shows 09, 13, 17 and 21", () => {
    const runs = ["2026-12-01T09:00:00Z", "2026-12-01T13:00:00Z", "2026-12-01T17:00:00Z"].map(at);

    assert.equal(nextRunsText(runs, "UTC", NOW), "Next: Tue 09:00, 13:00, 17:00 (your time)");
  });

  it("starts a new day where the clock passes midnight", () => {
    const runs = ["2026-12-01T21:00:00Z", "2026-12-02T09:00:00Z", "2026-12-02T13:00:00Z"].map(at);

    assert.equal(nextRunsText(runs, "UTC", NOW), "Next: Tue 21:00 · Wed 09:00, 13:00 (your time)");
  });

  it("adds the date to a day a week or more away", () => {
    assert.equal(nextRunsText([at("2026-12-07T09:00:00Z")], "UTC", NOW), "Next: Mon 7 Dec 09:00 (your time)");
  });

  it("is empty for no runs", () => {
    assert.equal(nextRunsText([], "UTC", NOW), "");
  });
});
