import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { NodeChange } from "@xyflow/react";
import type { CanvasNode } from "@/models/CanvasNode";
import { offFrameEdge } from "./frameEdge";
import { FRAME_PADDING } from "./workspace";

const move = (id: string, x: number, y: number): NodeChange<CanvasNode> => ({ type: "position", id, position: { x, y }, dragging: true });

describe("offFrameEdge", () => {
  it("keeps a dragged card FRAME_PADDING from its frame's top and left edges", () => {
    assert.deepEqual(offFrameEdge(move("FL-1/review", 0, 3)), move("FL-1/review", FRAME_PADDING, FRAME_PADDING));
    assert.deepEqual(offFrameEdge(move("FL-1/review", 80, 60)), move("FL-1/review", 80, 60));
  });

  it("leaves a pipeline's own move and other changes as they are", () => {
    const select: NodeChange<CanvasNode> = { type: "select", id: "FL-1/review", selected: true };

    assert.deepEqual(offFrameEdge(move("FL-1", 0, 0)), move("FL-1", 0, 0));
    assert.equal(offFrameEdge(select), select);
  });
});
