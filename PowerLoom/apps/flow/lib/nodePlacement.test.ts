import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Point } from "@/models/Point";
import { freeSpot } from "./nodePlacement";
import { NODE_HEIGHT, NODE_WIDTH } from "./workspace";

const clears = (a: Point, b: Point) => a.x >= b.x + NODE_WIDTH || b.x >= a.x + NODE_WIDTH || a.y >= b.y + NODE_HEIGHT || b.y >= a.y + NODE_HEIGHT;
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

describe("freeSpot", () => {
  it("keeps the spot asked for when no node covers it", () => {
    assert.deepEqual(freeSpot({ x: 300, y: 80 }, [{ x: 40, y: 40 }]), { x: 300, y: 80 });
  });

  it("keeps the spot asked for in an empty pipeline", () => {
    assert.deepEqual(freeSpot({ x: 120, y: 60 }, []), { x: 120, y: 60 });
  });

  it("moves a node dropped onto another to a nearby spot that clears it", () => {
    const taken = [{ x: 100, y: 100 }];
    const placed = freeSpot({ x: 110, y: 105 }, taken);

    assert.ok(clears(placed, taken[0]));
    assert.ok(distance(placed, { x: 110, y: 105 }) <= NODE_HEIGHT * 2);
  });

  it("clears every node of a crowded pipeline", () => {
    const taken = [{ x: 100, y: 100 }, { x: 100, y: 160 }, { x: 100, y: 40 }, { x: 340, y: 100 }];
    const placed = freeSpot({ x: 100, y: 100 }, taken);

    assert.ok(taken.every((other) => clears(placed, other)));
  });

  it("never places a node outside the frame's top or left edge", () => {
    const placed = freeSpot({ x: 0, y: 0 }, [{ x: 0, y: 0 }]);

    assert.ok(placed.x >= 0 && placed.y >= 0);
    assert.ok(clears(placed, { x: 0, y: 0 }));
  });
});
