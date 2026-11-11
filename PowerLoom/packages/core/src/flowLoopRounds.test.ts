import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { flowLoopRoundsOf } from "./flowLoopRounds";
import type { FlowTaskRow } from "./flowSteps";
import type { FlowDefinition } from "./models/FlowDefinition";

// develop → review (required); review → develop (optional, goes another round); review → release (optional, after the loop).
const definition: FlowDefinition = {
  nodes: [
    { id: "develop", type: "agent", agent: "dev", kind: "develop", title: "Develop", position: { x: 1, y: 0 } },
    { id: "review", type: "agent", agent: "rev", kind: "review", title: "Review", position: { x: 2, y: 0 } },
    { id: "release", type: "agent", agent: "rel", kind: "release", title: "Release", position: { x: 3, y: 0 } },
  ],
  edges: [
    { id: "e1", from: "develop", to: "review", kind: "required" },
    { id: "e2", from: "review", to: "develop", kind: "optional" },
    { id: "e3", from: "review", to: "release", kind: "optional" },
  ],
  loops: [{ closingEdge: "e2", max: 2 }],
};

function task(id: string, node: string, round: number, status: FlowTaskRow["status"]): FlowTaskRow {
  const key = round === 1 ? `FX-1:${node}` : `FX-1:${node}:r${round}`;

  return { id, kind: node, status, assignee: "agent:x", parentId: null, data: { flowExecutionId: "FX-1", flowNodeId: node, key, flowRound: round }, runs: 0, lastRunId: null };
}

// The same cases as the backend's FlowLoopRounds: the round is the highest one a loop node has a task for, and the stop reason
// comes once every task of the loop is done.
describe("flowLoopRoundsOf", () => {
  it("is round 0 with no stop reason before the loop's first task", () => {
    assert.deepEqual(flowLoopRoundsOf("FX-1", definition, []), [{ entry: "develop", nodes: ["develop", "review"], closingEdge: "e2", round: 0, max: 2, stopReason: null }]);
  });

  it("is the highest round with no stop reason while a task of the loop is open", () => {
    const tasks = [task("T-1", "develop", 1, "done"), task("T-2", "review", 1, "done"), task("T-3", "develop", 2, "open")];

    assert.deepEqual(flowLoopRoundsOf("FX-1", definition, tasks).map((loop) => [loop.round, loop.stopReason]), [[2, null]]);
  });

  it("says exited when the loop's last task closed before the maximum round", () => {
    const tasks = [task("T-1", "develop", 1, "done"), task("T-2", "review", 1, "done")];

    assert.deepEqual(flowLoopRoundsOf("FX-1", definition, tasks).map((loop) => [loop.round, loop.stopReason]), [[1, "exited"]]);
  });

  it("says limit-reached when it closed in the last round, whether the deciding agent handed on or stopped", () => {
    const tasks = [task("T-1", "develop", 1, "done"), task("T-2", "review", 1, "done"), task("T-3", "develop", 2, "done"), task("T-4", "review", 2, "done")];
    const handedOn = [...tasks, { ...task("T-5", "release", 1, "done"), data: { flowExecutionId: "FX-1", flowNodeId: "release", key: "FX-1:release" } }];

    assert.deepEqual(flowLoopRoundsOf("FX-1", definition, tasks).map((loop) => [loop.round, loop.stopReason]), [[2, "limit-reached"]]);
    assert.deepEqual(flowLoopRoundsOf("FX-1", definition, handedOn).map((loop) => [loop.round, loop.stopReason]), [[2, "limit-reached"]]);
  });

  it("gives no stop reason when a task of the loop was cancelled, and none for a flow without loops", () => {
    const tasks = [task("T-1", "develop", 1, "done"), task("T-2", "review", 1, "cancelled")];
    const plain: FlowDefinition = { nodes: definition.nodes.slice(0, 2), edges: [definition.edges[0]] };

    assert.deepEqual(flowLoopRoundsOf("FX-1", definition, tasks).map((loop) => loop.stopReason), [null]);
    assert.deepEqual(flowLoopRoundsOf("FX-1", plain, tasks), []);
  });
});
