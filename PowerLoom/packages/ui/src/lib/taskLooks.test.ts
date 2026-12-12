import assert from "node:assert/strict";
import { test } from "node:test";
import { kindTag, taskState } from "./taskLooks";

test("the coordinator's and the Inspector's kinds read as words", () => {
  assert.equal(kindTag("coordination").label, "Coordination");
  assert.equal(kindTag("inspection").label, "Inspection");
});

test("a custom task type reads as words, never as a raw id", () => {
  assert.equal(kindTag("data-fix").label, "Data fix");
});

test("a fact proposal reads as a fact to confirm, whatever its kind", () => {
  assert.equal(kindTag("question", true).label, "Fact to confirm");
  assert.equal(kindTag("question", true).tone, "kind-human");
  assert.equal(kindTag("question").label, "Question");
});

test("a hand-off question the Coordinator decides reads as that, and a fact proposal stays a fact", () => {
  assert.equal(kindTag("question", false, true).label, "Coordinator decides");
  assert.equal(kindTag("question", true, true).label, "Fact to confirm");
  assert.equal(taskState({ kind: "question", status: "open", assignee: "human", heldBy: [] }, true).label, "With the Coordinator");
  assert.equal(taskState({ kind: "question", status: "open", assignee: "human", heldBy: [] }).label, "Waits for you");
  assert.equal(taskState({ kind: "question", status: "answered", assignee: "human", heldBy: [] }, true).label, "Answered");
});

test("a dismissed question reads as rejected", () => {
  assert.equal(taskState({ kind: "question", status: "dismissed", assignee: "human", heldBy: [] }).label, "Rejected");
});
