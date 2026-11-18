import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { taskPillOf } from "./taskPills";

describe("taskPills", () => {
  it("opens on For you when the address names no status", () => {
    assert.equal(taskPillOf(undefined), "you");
    assert.equal(taskPillOf("held"), "you");
  });

  it("keeps the pill the address names, All included", () => {
    assert.equal(taskPillOf("you"), "you");
    assert.equal(taskPillOf("all"), "all");
    assert.equal(taskPillOf("done"), "done");
    assert.equal(taskPillOf("cancelled"), "cancelled");
  });

  it("opens on All under a scope, which asks for that flow's or execution's tasks", () => {
    assert.equal(taskPillOf(undefined, true), "all");
    assert.equal(taskPillOf("you", true), "you");
  });
});
