import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resultHrefOf } from "./resultLinks";
import type { ExecutionView } from "./views";

const run = (nodeId: string, taskId: string, outcome: string) => ({ nodeId, taskId, outcome }) as ExecutionView["runs"][number];

describe("resultHrefOf", () => {
  const view = { id: "FX-7", runs: [run("n1", "RT-1", "success"), run("n1", "RT-1", "success"), run("n2", "RT-2", "running")] };

  it("links a step with a finished run to its task's result on the execution page", () => {
    assert.equal(resultHrefOf(view, "n1"), "/executions/FX-7#result-RT-1");
  });

  it("has no link for a step that has not run, or whose only run is still going", () => {
    assert.equal(resultHrefOf(view, "n3"), undefined);
    assert.equal(resultHrefOf(view, "n2"), undefined);
  });
});
