import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SavedDefinition } from "@/models/FlowDefinition";
import { isDirty, openPipelines, pipelineDefinition, revertPipeline, snapshotOf, flattenPipelines } from "./workspace";
import { NO_SETTINGS } from "./flowSettings";

const agents = new Map([
  ["planner", { label: "Planner", handles: ["planning"] }],
  ["builder", { label: "Builder", handles: ["implementation"] }],
]);

// What the server stores for a flow with a loop: the loops it found, with the nodes and the entry it filled in.
const stored: SavedDefinition = {
  nodes: [
    { id: "develop", type: "agent", agent: "planner", kind: "planning", title: "Develop", runs: 1, position: { x: 100, y: 100 } },
    { id: "review", type: "agent", agent: "builder", kind: "implementation", title: "Review", runs: 1, position: { x: 500, y: 100 } },
  ],
  edges: [
    { id: "e1", from: "develop", to: "review", kind: "required" },
    { id: "e2", from: "review", to: "develop", kind: "optional" },
  ],
  loops: [{ closingEdge: "e2", max: 5, nodes: ["develop", "review"], entry: "develop" }],
};

function opened() {
  const [pipeline] = openPipelines([{ id: "FL-1", name: "Flow", definition: stored, position: { x: 0, y: 0 } }], agents);

  return { pipeline, ...flattenPipelines([pipeline]) };
}

describe("a flow whose loops the server filled in", () => {
  it("opens clean, with the stored maximum on the closing call", () => {
    const { pipeline, nodes, edges } = opened();
    const definition = pipelineDefinition("FL-1", nodes, edges, pipeline.frame);

    assert.equal(edges.find((edge) => edge.id === "FL-1/e2")?.data?.loopMax, 5);
    assert.deepEqual(definition.loops, [{ closingEdge: "e2", max: 5 }]);
    assert.equal(isDirty(snapshotOf("Flow", definition, NO_SETTINGS), "Flow", definition, NO_SETTINGS), false);
  });

  it("is dirty once the number is changed, and a revert brings the stored maximum back", () => {
    const { pipeline, nodes, edges } = opened();
    const saved = snapshotOf("Flow", pipelineDefinition("FL-1", nodes, edges, pipeline.frame), NO_SETTINGS);
    const edited = edges.map((edge) => (edge.id === "FL-1/e2" ? { ...edge, data: { ...edge.data!, loopMax: 2 } } : edge));
    const definition = pipelineDefinition("FL-1", nodes, edited, pipeline.frame);

    assert.equal(isDirty(saved, "Flow", definition, NO_SETTINGS), true);

    const reverted = revertPipeline(nodes, edited, "FL-1", saved, pipeline.frame, agents);

    assert.equal(reverted.edges.find((edge) => edge.id === "FL-1/e2")?.data?.loopMax, 5);
    assert.equal(isDirty(saved, "Flow", pipelineDefinition("FL-1", reverted.nodes, reverted.edges, reverted.frame), NO_SETTINGS), false);
  });
});
