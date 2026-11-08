import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { BlockStep } from "@/models/BlockStep";
import type { ExecutionBlock } from "@/models/ExecutionBlock";
import { pillCounts, shownBlocks, taskPillOf } from "./taskPills";

function human(key: string, bucket: "you" | "done" | "cancelled"): BlockStep {
  return { type: "human", key, taskId: key, title: key, status: "open", bucket, updatedAt: "" };
}

function block(id: string, steps: BlockStep[]): ExecutionBlock {
  return { id, flowName: "F", status: "running", waitsOnYou: false, target: { kind: "task", label: "", url: "", external: false }, targetTitle: null, startedAt: "", steps, progress: { done: 0, total: 0 } };
}

const blocks = [block("FX-1", [human("HT-1", "you"), human("HT-2", "done")]), block("FX-2", [human("HT-3", "cancelled")])];

describe("taskPills", () => {
  it("reads All when the address names no known pill", () => {
    assert.equal(taskPillOf("held"), "all");
    assert.equal(taskPillOf("you"), "you");
  });

  it("counts steps per pill", () => {
    assert.deepEqual([...pillCounts(blocks)], [["you", 1], ["all", 3], ["done", 1], ["cancelled", 1]]);
  });

  it("shows a block when one of its steps matches, with only the matching steps", () => {
    assert.deepEqual(shownBlocks(blocks, "you").map((shown) => [shown.id, shown.steps.map((step) => step.key)]), [["FX-1", ["HT-1"]]]);
  });
});
