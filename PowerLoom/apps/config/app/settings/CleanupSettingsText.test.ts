import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { it } from "node:test";

it("says the daily cleanup runs in the Work hours zone or this PC's, never UTC", () => {
  const source = readFileSync(new URL("./CleanupSettingsForm.tsx", import.meta.url), "utf8");

  assert.ok(source.includes("Daily at 21:00 your time (the Work hours zone, or this PC&apos;s when none is saved)"));
  assert.equal(source.includes("UTC when none"), false);
});
