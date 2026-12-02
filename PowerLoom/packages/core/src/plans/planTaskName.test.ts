import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { planTaskName } from "./planTaskName";

describe("a plan task's name", () => {
  it("is its own name", () => {
    assert.equal(planTaskName({ name: " Add the archiver ", type: "auto" }, 0), "Add the archiver");
  });

  it("is a checkpoint label made from the type when GSD gave none", () => {
    assert.equal(planTaskName({ name: null, type: "checkpoint:human-verify" }, 2), "Checkpoint: human verify");
    assert.equal(planTaskName({ type: "checkpoint:" }, 2), "Checkpoint");
  });

  it("is its place in the plan for any other nameless task", () => {
    assert.equal(planTaskName({ name: null, type: "auto" }, 1), "Task 2");
    assert.equal(planTaskName({ name: "  " }, 0), "Task 1");
  });
});
