import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CleanupPeriodField } from "../models/CleanupPeriodField";
import type { CleanupPeriods } from "../models/CleanupPeriods";
import { CLEANUP_AREAS } from "./cleanupAreas";
import { CLEANUP_PRESETS, keepChoices, logKeepChoices, presetOf, withPeriod } from "./cleanupPeriods";

const BALANCED: CleanupPeriods = { closedPbiDays: 30, trashDays: 90, failedImportDays: 30, runEventDays: 90, failedRunEventDays: 180, browserArtefactDays: 14, failedRunBrowserArtefactDays: 60, sqlSnapshotDays: 30, sqlAutoBackupDays: 30, receivedReportDays: 90 };

const PERIODS = CLEANUP_AREAS.flatMap((area) => area.periods);

function periodOf(field: CleanupPeriodField) {
  return PERIODS.find((period) => period.field === field)!;
}

function offered(field: CleanupPeriodField, periods: CleanupPeriods, savedDays = periods[field]): number[] {
  return keepChoices(periodOf(field), periods, savedDays).map((choice) => choice.value);
}

describe("keepChoices", () => {
  it("lists the keep periods from the shortest to Never delete", () => {
    assert.deepEqual(offered("trashDays", BALANCED), [7, 14, 30, 60, 90, 180, 365, 0]);
  });

  it("adds a saved or chosen value that isn't listed, in its place", () => {
    const choices = keepChoices(periodOf("trashDays"), { ...BALANCED, trashDays: 45 }, 1);

    assert.deepEqual(choices.map((choice) => choice.label).slice(0, 5), ["1 day", "1 week", "2 weeks", "1 month", "45 days"]);
  });

  it("offers a failed run's traces from the successful runs' period up, or Never delete", () => {
    assert.deepEqual(offered("failedRunEventDays", BALANCED), [90, 180, 365, 0]);
  });

  it("offers a failed run's recordings from the others' period up, without Never delete", () => {
    assert.deepEqual(offered("failedRunBrowserArtefactDays", BALANCED), [14, 30, 60, 90, 180, 365]);
  });

  it("offers every period for a failed run while the first is Never delete", () => {
    const periods = { ...BALANCED, browserArtefactDays: 0 };

    assert.deepEqual(offered("failedRunBrowserArtefactDays", periods), [7, 14, 30, 60, 90, 180, 365, 0]);
  });

  it("keeps the chosen value listed even when it no longer fits", () => {
    assert.deepEqual(offered("failedRunEventDays", { ...BALANCED, failedRunEventDays: 30 }), [30, 90, 180, 365, 0]);
  });
});

describe("presetOf", () => {
  it("recognises each preset", () => {
    CLEANUP_PRESETS.forEach((preset) => assert.equal(presetOf(preset.periods), preset.id));
  });

  it("calls PowerLoom's defaults balanced", () => {
    assert.equal(presetOf(BALANCED), "balanced");
  });

  it("is custom once any one period differs", () => {
    assert.equal(presetOf({ ...BALANCED, sqlAutoBackupDays: 60 }), "custom");
  });

  it("has presets PowerLoom accepts", () => {
    CLEANUP_PRESETS.forEach((preset) => PERIODS.forEach((period) => assert.deepEqual(withPeriod(preset.periods, period.field, preset.periods[period.field]), preset.periods)));
  });
});

describe("withPeriod", () => {
  it("changes only the chosen period when the others still fit", () => {
    assert.deepEqual(withPeriod(BALANCED, "trashDays", 7), { ...BALANCED, trashDays: 7 });
  });

  it("raises a failed run's traces with the successful runs' period", () => {
    assert.equal(withPeriod(BALANCED, "runEventDays", 365).failedRunEventDays, 365);
  });

  it("keeps a failed run's traces for ever whatever the successful runs' period", () => {
    assert.equal(withPeriod({ ...BALANCED, failedRunEventDays: 0 }, "runEventDays", 365).failedRunEventDays, 0);
  });

  it("raises a failed run's recordings with the others' period", () => {
    assert.equal(withPeriod(BALANCED, "browserArtefactDays", 90).failedRunBrowserArtefactDays, 90);
  });

  it("shortens a failed run's Never delete to a year once the others have a period", () => {
    const kept = { ...BALANCED, browserArtefactDays: 0, failedRunBrowserArtefactDays: 0 };

    assert.equal(withPeriod(kept, "browserArtefactDays", 14).failedRunBrowserArtefactDays, 365);
  });
});

describe("logKeepChoices", () => {
  it("offers the keep lengths without Never delete, shortest first", () => {
    assert.deepEqual(logKeepChoices(90, 90).map((choice) => choice.value), [7, 14, 30, 60, 90, 180, 365]);
  });

  it("keeps a saved or chosen length that isn't listed, in its place", () => {
    assert.deepEqual(logKeepChoices(45, 1000).map((choice) => choice.label), ["1 week", "2 weeks", "1 month", "45 days", "2 months", "3 months", "6 months", "1 year", "1000 days"]);
  });
});
