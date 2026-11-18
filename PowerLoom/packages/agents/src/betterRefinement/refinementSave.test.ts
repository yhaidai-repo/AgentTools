import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { WriterTarget } from "../toolset/models/WriterTarget";
import { RefinementWriter } from "./RefinementWriter";

function target(overrides: Partial<WriterTarget>): WriterTarget {
  return { tasks: [], taskIds: [], stoppedEarly: false, ...overrides } as unknown as WriterTarget;
}

// KI-017: RUN-6769 created planning task DT-39263-001 but the formal refinement was not saved.
describe("the refinement writer's save (KI-017)", () => {
  const writer = new RefinementWriter({} as never);
  const created = [{ assignee: "planning" }] as WriterTarget["tasks"];

  it("saves with the tasks the run created: the toolset commits both as one, so a failed save takes the tasks back", () => {
    assert.equal(writer.savesWithTasks, true);
  });

  it("fails a run that created tasks but never saved its refinement, naming them", async () => {
    await assert.rejects(writer.commit(target({ tasks: created, taskIds: ["DT-39263-001"] })), /created DT-39263-001 but never saved its refinement/);
  });

  it("keeps the tasks of a run stopped early, which the user re-runs", async () => {
    assert.deepEqual(await writer.commit(target({ tasks: created, taskIds: ["DT-39263-001"], stoppedEarly: true })), []);
  });

  it("has nothing to save for a run that created nothing and wrote no refinement", async () => {
    assert.deepEqual(await writer.commit(target({})), []);
    assert.deepEqual(writer.settlement(), { kind: "missing", output: "a refinement (write_refinement)" });
  });
});
