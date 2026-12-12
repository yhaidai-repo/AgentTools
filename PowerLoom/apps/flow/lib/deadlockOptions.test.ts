import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { deleteDependencyOptions, removeDependencyOptions } from "./deadlockOptions";

describe("the windows of a deadlock hold", () => {
  it("say the task stops waiting for the other", () => {
    assert.equal(removeDependencyOptions("RT-1", "RT-2").message, "RT-1 stops waiting for RT-2.");
  });

  it("say the other task is gone and not created again, and warn", () => {
    const options = deleteDependencyOptions("RT-2");

    assert.equal(options.title, "Delete RT-2?");
    assert.equal(options.message, "It is gone from the pages and agents don't create it again.");
    assert.equal(options.isDanger, true);
  });
});
