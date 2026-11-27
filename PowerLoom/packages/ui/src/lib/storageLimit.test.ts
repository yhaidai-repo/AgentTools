import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isOverStorageLimit, storageLimitChoices, storageNowText } from "./storageLimit";

const GB = 1024 * 1024 * 1024;

describe("storageLimitChoices", () => {
  it("offers no limit and the listed sizes", () => {
    assert.deepEqual(storageLimitChoices([0]).map((choice) => choice.label), ["No limit", "1 GB", "2 GB", "5 GB", "10 GB", "20 GB", "50 GB"]);
  });

  it("adds a saved size that isn't listed, in its place", () => {
    assert.deepEqual(storageLimitChoices([1536])[2], { value: 1536, label: "1.5 GB" });
  });
});

describe("storageNowText", () => {
  it("says the size beside the limit, if there is one", () => {
    assert.equal(storageNowText(1.2 * GB, 5120), "Now 1.2 GB of 5 GB");
    assert.equal(storageNowText(1.2 * GB, 0), "Now 1.2 GB");
  });
});

describe("isOverStorageLimit", () => {
  it("is over only past a limit", () => {
    assert.equal(isOverStorageLimit(GB + 1, 1024), true);
    assert.equal(isOverStorageLimit(GB, 1024), false);
    assert.equal(isOverStorageLimit(GB, 0), false);
  });
});
