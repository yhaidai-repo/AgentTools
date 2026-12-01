import assert from "node:assert/strict";
import { test } from "node:test";
import { kindTag } from "./taskLooks";

test("the coordinator's and the Inspector's kinds read as words", () => {
  assert.equal(kindTag("coordination").label, "Coordination");
  assert.equal(kindTag("inspection").label, "Inspection");
});

test("a custom task type reads as words, never as a raw id", () => {
  assert.equal(kindTag("data-fix").label, "Data fix");
});
