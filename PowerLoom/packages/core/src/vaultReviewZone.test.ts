import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { vaultReviewZoneOf } from "./vaultReviewZone";

describe("the vault review's default zone", () => {
  it("is the zone the vaults share", () => {
    assert.deepEqual(vaultReviewZoneOf(["Asia/Bangkok", "Asia/Bangkok"], "Asia/Tokyo"), { timeZone: "Asia/Bangkok", vaultsDiffer: false });
  });

  it("is the first vault's zone, and says the vaults differ, when they do", () => {
    assert.deepEqual(vaultReviewZoneOf(["Asia/Bangkok", "Europe/Kyiv"], "Asia/Tokyo"), { timeZone: "Asia/Bangkok", vaultsDiffer: true });
  });

  it("is this PC's zone while there is no vault", () => {
    assert.deepEqual(vaultReviewZoneOf([], "Asia/Tokyo"), { timeZone: "Asia/Tokyo", vaultsDiffer: false });
  });
});
