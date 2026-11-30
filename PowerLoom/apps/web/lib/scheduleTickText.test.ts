import assert from "node:assert/strict";
import { it } from "node:test";
import { tickResultText } from "./scheduleTickText";

it("says what the last tick did in plain words, with no stored phrasing left", () => {
  assert.equal(tickResultText("VR-006 still waits; no new task"), "waiting for VR-006");
  assert.equal(tickResultText("VR-007 created"), "created VR-007");
  assert.equal(tickResultText("no task: demo isn't an active vault."), "demo isn't an active vault.");
  assert.equal(tickResultText("something else"), "something else");
  assert.equal(tickResultText(null), "");
  assert.equal(tickResultText(""), "");
});
