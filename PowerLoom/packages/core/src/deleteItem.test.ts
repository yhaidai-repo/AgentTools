import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isDeletableItem } from "./deleteItem";

describe("isDeletableItem", () => {
  it("offers delete on every open question and task, a test task and a task type of its own too, but not on a result", () => {
    assert.equal(isDeletableItem({ kind: "test", status: "open" }), true);
    assert.equal(isDeletableItem({ kind: "security-review", status: "open" }), true);
    assert.equal(isDeletableItem({ kind: "question", status: "open" }), true);
    assert.equal(isDeletableItem({ kind: "test-report", status: "done" }), false);
    assert.equal(isDeletableItem({ kind: "test", status: "in-progress" }), false);
  });

  it("lets a review task without a pull request go, and keeps one of a pull request for its review", () => {
    assert.equal(isDeletableItem({ kind: "review", status: "blocked", data: { pcCheckout: "D:/repos/x" } }), true);
    assert.equal(isDeletableItem({ kind: "review", status: "open", data: { prId: 6815 } }), false);
  });
});
