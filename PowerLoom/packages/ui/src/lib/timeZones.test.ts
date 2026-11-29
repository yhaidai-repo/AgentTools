import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { currentZoneName, offsetOf, timeZoneChoices } from "./timeZones";

const WINTER = new Date("2026-01-15T12:00:00Z");

describe("the time zone select", () => {
  it("lists every zone once, by name, with UTC among them", () => {
    const choices = timeZoneChoices(WINTER, "UTC");
    const values = choices.map((choice) => choice.value);

    assert.ok(values.includes("UTC"));
    assert.ok(values.includes("Europe/Kyiv"));
    assert.equal(new Set(values).size, values.length);
    assert.deepEqual(values, [...values].sort((a, b) => a.localeCompare(b)));
  });

  it("shows each zone with its offset at that moment", () => {
    const kyiv = timeZoneChoices(WINTER, "UTC").find((choice) => choice.value === "Europe/Kyiv");

    assert.equal(kyiv?.label, "Europe/Kyiv (UTC+02:00)");
    assert.equal(offsetOf("UTC", WINTER), "UTC+00:00");
    assert.equal(offsetOf("America/New_York", WINTER), "UTC-05:00");
  });

  it("names renamed zones as the tz database does now, also when the old name was saved", () => {
    const values = timeZoneChoices(WINTER, "Europe/Kiev").map((choice) => choice.value);

    assert.ok(values.includes("Europe/Kyiv") && values.includes("Asia/Kolkata"));
    assert.ok(!values.includes("Europe/Kiev") && !values.includes("Asia/Calcutta"));
    assert.equal(currentZoneName("Europe/Kiev"), "Europe/Kyiv");
    assert.equal(currentZoneName("Europe/Warsaw"), "Europe/Warsaw");
  });

  it("keeps a saved zone the runtime doesn't list", () => {
    const kept = timeZoneChoices(WINTER, "Not/AZone").find((choice) => choice.value === "Not/AZone");

    assert.deepEqual(kept, { value: "Not/AZone", label: "Not/AZone (offset unknown)" });
  });
});
