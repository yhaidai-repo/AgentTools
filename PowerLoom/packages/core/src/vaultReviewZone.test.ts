import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { vaultReviewZoneOf } from "./vaultReviewZone";

describe("the vault review's default zone", () => {
  it("is the zone the vaults share", () => {
    assert.deepEqual(vaultReviewZoneOf(["Asia/Bangkok", "Asia/Bangkok"]), { timeZone: "Asia/Bangkok", vaultsDiffer: false });
  });

  it("is the first vault's zone, and says the vaults differ, when they do", () => {
    assert.deepEqual(vaultReviewZoneOf(["Asia/Bangkok", "Europe/Kyiv"]), { timeZone: "Asia/Bangkok", vaultsDiffer: true });
  });

  it("ignores a vault that saved no zone, and is UTC when none did", () => {
    assert.deepEqual(vaultReviewZoneOf([null, "Europe/Kyiv", null]), { timeZone: "Europe/Kyiv", vaultsDiffer: false });
    assert.deepEqual(vaultReviewZoneOf([null, null]), { timeZone: null, vaultsDiffer: false });
  });
});
