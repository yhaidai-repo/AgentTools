import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { deadlockOf } from "./deadlockReason";

// The texts are the ones the C# DependencyCycles.DeadlockReason writes (T/Tasks/TaskDependenciesTests).
describe("deadlockOf", () => {
  it("names the held task and the item it waits for", () => {
    assert.deepEqual(deadlockOf("Deadlock: DT-39657-001 waits for RT-39657-008, and RT-39657-008 waits for DT-39657-001"), { taskId: "DT-39657-001", dependencyId: "RT-39657-008" });
  });

  it("reads a longer chain the same way", () => {
    assert.deepEqual(deadlockOf("Deadlock: DT-7-001 waits for RT-7-002, and RT-7-002 waits for DT-7-001 through XT-7-003, XT-7-004"), { taskId: "DT-7-001", dependencyId: "RT-7-002" });
  });

  it("ignores every other hold", () => {
    assert.equal(deadlockOf("Waiting for RT-7-002"), null);
    assert.equal(deadlockOf("Budget exceeded: $5.95 of $5.00"), null);
    assert.equal(deadlockOf("Waiting for refinement: RT-7-002"), null);
  });
});
