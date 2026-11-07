import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ownerPrefix } from "./ownerPrefix";

describe("ownerPrefix", () => {
  it("is empty when the variable is unset, empty or blank", () => {
    assert.equal(ownerPrefix({}), "");
    assert.equal(ownerPrefix({ POWERLOOM_OWNER_PREFIX: "" }), "");
    assert.equal(ownerPrefix({ POWERLOOM_OWNER_PREFIX: "  " }), "");
  });

  it("is the trimmed value", () => {
    assert.equal(ownerPrefix({ POWERLOOM_OWNER_PREFIX: " flowdev- " }), "flowdev-");
  });

  it("refuses characters that don't belong in folder names, URLs and volume names", () => {
    assert.throws(() => ownerPrefix({ POWERLOOM_OWNER_PREFIX: "a/b" }), /may hold only letters/);
    assert.throws(() => ownerPrefix({ POWERLOOM_OWNER_PREFIX: "a b" }), /may hold only letters/);
  });
});
