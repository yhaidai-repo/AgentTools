import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { taskPillOf } from "./taskPills";

describe("taskPills", () => {
  it("reads All when the address names no known pill", () => {
    assert.equal(taskPillOf("held"), "all");
    assert.equal(taskPillOf("you"), "you");
  });
});
