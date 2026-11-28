import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CLEANUP_AREAS, areaLabelOf, areaSizeOf, shareText } from "./cleanupAreas";

// Every store PowerLoom measures; `unattributed-run-events` is no vault's storage.
const MEASURED_STORES = ["closed-pbis", "trash", "failed-imports", "run-events", "failed-run-events", "tool-call-log", "outside-reads-log", "failure-reports", "run-tool-calls", "browser-artefacts", "sql-snapshots", "sql-backups", "received-problem-reports"];

const traces = CLEANUP_AREAS.find((area) => area.id === "run-traces")!;

describe("CLEANUP_AREAS", () => {
  it("puts every measured store in exactly one area", () => {
    assert.deepEqual(CLEANUP_AREAS.flatMap((area) => area.stores).sort(), [...MEASURED_STORES].sort());
  });

  it("offers every keep period on exactly one row", () => {
    assert.deepEqual(
      CLEANUP_AREAS.flatMap((area) => area.periods.map((period) => period.field)),
      ["closedPbiDays", "trashDays", "failedImportDays", "runEventDays", "failedRunEventDays", "browserArtefactDays", "failedRunBrowserArtefactDays", "sqlSnapshotDays", "sqlAutoBackupDays", "receivedReportDays"],
    );
  });

  it("offers every PowerLoom-wide log period once, the logs' own on their row and the no-vault trace with run traces", () => {
    const logs = CLEANUP_AREAS.find((area) => area.id === "activity-logs")!;

    assert.deepEqual(logs.periods, []);
    assert.deepEqual(logs.logPeriods?.map((period) => period.field), ["toolCallRetentionDays", "dataAccessRetentionDays"]);
    assert.deepEqual(traces.logPeriods?.map((period) => period.field), ["unattributedRunEventDays"]);
    assert.deepEqual(CLEANUP_AREAS.flatMap((area) => area.logPeriods ?? []).map((period) => period.field).sort(), ["dataAccessRetentionDays", "toolCallRetentionDays", "unattributedRunEventDays"]);
  });

  it("gives each area its own colour", () => {
    assert.equal(new Set(CLEANUP_AREAS.map((area) => area.color)).size, CLEANUP_AREAS.length);
  });
});

describe("areaLabelOf", () => {
  it("names the area a store belongs to", () => {
    assert.equal(areaLabelOf("failed-run-events"), "Run traces");
    assert.equal(areaLabelOf("sql-backups"), "SQL snapshots and backups");
  });

  it("keeps the key of a store in no area", () => {
    assert.equal(areaLabelOf("unattributed-run-events"), "unattributed-run-events");
  });
});

describe("areaSizeOf", () => {
  it("sums the area's stores and no others", () => {
    const sizes = [
      { store: "run-events", bytes: 100 },
      { store: "failed-run-events", bytes: 50 },
      { store: "trash", bytes: 7 },
    ];

    assert.deepEqual(areaSizeOf(traces, sizes), { bytes: 150, notes: [] });
  });

  it("keeps each store's note once, beside what could be measured", () => {
    const sizes = [
      { store: "run-events", bytes: 100, note: "silent" },
      { store: "failed-run-events", bytes: 0, note: "silent" },
    ];

    assert.deepEqual(areaSizeOf(traces, sizes), { bytes: 100, notes: ["silent"] });
  });

  it("is unknown when none of its stores was measured", () => {
    assert.equal(areaSizeOf(traces, [{ store: "trash", bytes: 7, note: null }]), null);
  });
});

describe("shareText", () => {
  it("says whole percents, and names a share too small for one", () => {
    assert.equal(shareText(1, 3), "33%");
    assert.equal(shareText(1, 1000), "<1%");
    assert.equal(shareText(0, 1000), "0%");
    assert.equal(shareText(0, 0), "0%");
  });
});
