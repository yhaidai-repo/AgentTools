import assert from "node:assert/strict";
import { test } from "node:test";
import { failureShare } from "./failureShare";

test("the share is the failed calls in whole percent of the calls", () => {
  assert.equal(failureShare(85, 1859), "5%");
  assert.equal(failureShare(12, 26), "46%");
});

test("a share that rounds to nothing still shows the tool failed", () => {
  assert.equal(failureShare(1, 1000), "<1%");
});

test("no calls or no failures is 0%", () => {
  assert.equal(failureShare(0, 10), "0%");
  assert.equal(failureShare(0, 0), "0%");
});
