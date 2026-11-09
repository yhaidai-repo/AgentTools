import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { BlockStep } from "@/models/BlockStep";
import type { ExecutionBlock } from "@/models/ExecutionBlock";
import type { TaskOutsideFlow } from "@/models/TaskOutsideFlow";
import { pillCounts, shownBlocks, shownOutside, taskPillOf } from "./taskPills";

function human(key: string, bucket: "you" | "done" | "cancelled"): BlockStep {
  return { type: "human", key, taskId: key, title: key, status: "open", bucket, updatedAt: "" };
}

function block(id: string, steps: BlockStep[]): ExecutionBlock {
  return { id, flowName: "F", status: "running", waitsOnYou: false, target: { kind: "task", label: "", url: "", external: false }, targetTitle: null, startedAt: "", lastChangeAt: "", steps, progress: { done: 0, total: 0 } };
}

function outsideTask(id: string, bucket: TaskOutsideFlow["bucket"]): TaskOutsideFlow {
  return { id, kind: "research", title: id, status: "open", bucket, updatedAt: "" };
}

const blocks = [block("FX-1", [human("HT-1", "you"), human("HT-2", "done")]), block("FX-2", [human("HT-3", "cancelled")])];

describe("taskPills", () => {
  it("reads All when the address names no known pill", () => {
    assert.equal(taskPillOf("held"), "all");
    assert.equal(taskPillOf("you"), "you");
  });

  it("counts steps per pill", () => {
    assert.deepEqual([...pillCounts({ executions: blocks, outside: [] })], [["you", 1], ["all", 3], ["done", 1], ["cancelled", 1]]);
  });

  it("counts the tasks outside any flow with the steps", () => {
    const outside = [outsideTask("RT-1", "you"), outsideTask("RT-2", "open"), outsideTask("RT-3", "done")];

    assert.deepEqual([...pillCounts({ executions: blocks, outside })], [["you", 2], ["all", 6], ["done", 2], ["cancelled", 1]]);
  });

  it("keeps the tasks outside any flow the pill matches, all of them under All", () => {
    const outside = [outsideTask("RT-1", "you"), outsideTask("RT-2", "open")];

    assert.deepEqual(shownOutside(outside, "you").map((task) => task.id), ["RT-1"]);
    assert.equal(shownOutside(outside, "all").length, 2);
  });

  it("shows a block when one of its steps matches, with only the matching steps", () => {
    assert.deepEqual(shownBlocks(blocks, "you").map((shown) => [shown.id, shown.steps.map((step) => step.key)]), [["FX-1", ["HT-1"]]]);
  });
});
