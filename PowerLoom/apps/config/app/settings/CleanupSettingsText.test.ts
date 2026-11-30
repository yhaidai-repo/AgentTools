import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { it } from "node:test";

it("says the daily cleanup runs at 21:00, with no zone named and never UTC", () => {
  const source = readFileSync(new URL("./CleanupSettingsForm.tsx", import.meta.url), "utf8");

  assert.ok(source.includes("Daily at 21:00, and when storage passes the limit."));
  assert.equal(source.includes("your time"), false);
  assert.equal(source.includes("UTC when none"), false);
});
