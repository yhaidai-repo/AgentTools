import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { driftSection, latestExportText, readLatestExport } from "./latestExport";

const latest = { folder: ".sql-snapshots/app/20261108T090000Z", createdAt: "2026-11-08T09:00:00.000Z", schemaFingerprint: { "table dbo.A": "1", "table dbo.B": "2" } };

describe("latest export pointer", () => {
  it("round-trips, and reads a missing or damaged file as none", () => {
    assert.deepEqual(readLatestExport(latestExportText(latest)), latest);
    assert.equal(readLatestExport(null), null);
    assert.equal(readLatestExport("{ nope"), null);
    assert.equal(readLatestExport(JSON.stringify({ folder: "x" })), null);
  });
});

describe("driftSection", () => {
  it("says nothing without an earlier export, and says when nothing changed", () => {
    assert.equal(driftSection(null, latest.schemaFingerprint), "");
    assert.match(driftSection(latest, latest.schemaFingerprint), /No schema changes since \.sql-snapshots\/app\/20261108T090000Z/);
  });

  it("lists what changed and says to export again", () => {
    const section = driftSection(latest, { "table dbo.A": "9", "table dbo.C": "3" });

    assert.match(section, /3 object\(s\) changed since/);
    assert.match(section, /- changed: table dbo\.A/);
    assert.match(section, /- added: table dbo\.C/);
    assert.match(section, /- removed: table dbo\.B/);
  });
});
