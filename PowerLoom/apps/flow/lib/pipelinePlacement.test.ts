import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CanvasNode } from "@/models/CanvasNode";
import type { FlowNode } from "@/models/FlowDefinition";
import { newPipelinePosition } from "./pipelinePlacement";
import { FIRST_NODE_SPOT, frameRects, frameSize, HEADER_HEIGHT, newPipeline, PIPELINE_GAP, pointBelowCanvas } from "./workspace";

const none = new Set<string>();

function card(pipelineId: string, x: number, y: number): FlowNode {
  return { id: `${pipelineId}/a-${x}-${y}`, type: "agent", parentId: pipelineId, extent: "parent", position: { x, y }, data: { agentId: "a", agentLabel: "A", handles: ["k"], kind: "k", titleTemplate: "t", runs: 1 } };
}

function canvasWith(id: string, x: number, y: number): CanvasNode[] {
  return [newPipeline(id, { x, y }).group, card(id, FIRST_NODE_SPOT.x, FIRST_NODE_SPOT.y), card(id, FIRST_NODE_SPOT.x + 260, FIRST_NODE_SPOT.y)];
}

describe("a new pipeline dropped on the canvas", () => {
  it("puts its frame's corner at the drop point when the spot is clear", () => {
    const nodes = canvasWith("FL-001", 0, 100);

    assert.deepEqual(newPipelinePosition(nodes, none, { x: 900, y: 120 }), { x: 900, y: 120 });
    assert.deepEqual(newPipelinePosition([], none, { x: -40, y: 7 }), { x: -40, y: 7 });
  });

  it("moves down below a pipeline it would cover, header included, and leaves that pipeline where it is", () => {
    const nodes = canvasWith("FL-001", 0, 100);
    const [existing] = frameRects(nodes, none);
    const placed = newPipelinePosition(nodes, none, { x: 50, y: 110 });

    assert.deepEqual(placed, { x: 50, y: existing.y + existing.height + PIPELINE_GAP + HEADER_HEIGHT });
  });

  it("counts a collapsed pipeline as its header only", () => {
    const nodes = canvasWith("FL-001", 0, 100);
    const below = 100 + frameSize([{ position: FIRST_NODE_SPOT }]).height;

    assert.deepEqual(newPipelinePosition(nodes, new Set(["FL-001"]), { x: 0, y: below }), { x: 0, y: below });
  });

  it("goes below every pipeline when added without a point", () => {
    const nodes = canvasWith("FL-001", 30, 100);

    assert.deepEqual(newPipelinePosition(nodes, none, null), pointBelowCanvas(nodes));
  });
});
