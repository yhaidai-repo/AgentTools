import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { FrameRect } from "@/models/FrameRect";
import { grownFrames, LOAD_OVERLAP_TOLERANCE, resolveOverlaps } from "./overlaps";
import { HEADER_HEIGHT, PIPELINE_GAP } from "./workspace";

const frame = (id: string, y: number, height = 300, x = 0, width = 640): FrameRect => ({ id, x, y, width, height });
const below = (other: FrameRect) => other.y + other.height + PIPELINE_GAP + HEADER_HEIGHT;

describe("resolveOverlaps", () => {
  it("leaves frames that overlap by the load tolerance or less where they were saved, and resolves them on a later growth", () => {
    const upper = frame("a", 100);
    const slightly = frame("b", below(upper) - PIPELINE_GAP - LOAD_OVERLAP_TOLERANCE);
    const deeper = frame("c", below(upper) - PIPELINE_GAP - LOAD_OVERLAP_TOLERANCE - 1, 300, 1000);

    assert.equal(resolveOverlaps([upper, slightly], [], LOAD_OVERLAP_TOLERANCE).size, 0);
    assert.equal(resolveOverlaps([upper, slightly], ["a"]).size, 1);
    assert.equal(resolveOverlaps([upper, { ...deeper, x: 0 }], [], LOAD_OVERLAP_TOLERANCE).size, 1);
  });

  it("moves nothing when the frames clear each other, headers included", () => {
    const frames = [frame("a", 100), frame("b", below(frame("a", 100))), frame("c", 100, 300, 800)];

    assert.equal(resolveOverlaps(frames).size, 0);
  });

  it("pushes the frame below a grown one down by what is needed, and keeps the grown one in place", () => {
    const grown = frame("a", 100, 600);
    const moves = resolveOverlaps([grown, frame("b", 500)], ["a"]);

    assert.deepEqual(moves.get("b"), { x: 0, y: below(grown) });
    assert.equal(moves.has("a"), false);
  });

  it("pushes the frames further down in turn", () => {
    const grown = frame("a", 100, 600);
    const first = frame("b", below(frame("a", 100, 300)));
    const second = frame("c", below(first) + 0);
    const moves = resolveOverlaps([grown, first, second], ["a"]);
    const movedFirst = { ...first, y: moves.get("b")?.y ?? first.y };

    assert.equal(moves.get("b")?.y, below(grown));
    assert.equal(moves.get("c")?.y, below(movedFirst));
  });

  it("moves a frame that a grown one now covers from the side below it, not the grown one", () => {
    const grown = frame("a", 100, 300, 0, 900);
    const neighbour = frame("b", 100, 300, 700);
    const moves = resolveOverlaps([grown, neighbour], ["a"]);

    assert.deepEqual(moves.get("b"), { x: 700, y: below(grown) });
    assert.equal(moves.has("a"), false);
  });

  it("settles a load from the top down, so the lower one of two overlapping frames moves", () => {
    const moves = resolveOverlaps([frame("low", 150), frame("high", 100)]);

    assert.deepEqual([...moves.keys()], ["low"]);
    assert.equal(moves.get("low")?.y, below(frame("high", 100)));
  });

  it("is stable: resolving the result again moves nothing", () => {
    const frames = [frame("a", 100, 600), frame("b", 300), frame("c", 400, 300, 300)];
    const moves = resolveOverlaps(frames, ["a"]);
    const settled = frames.map((item) => ({ ...item, y: moves.get(item.id)?.y ?? item.y }));

    assert.equal(resolveOverlaps(settled, ["a"]).size, 0);
    assert.equal(resolveOverlaps(settled).size, 0);
  });
});

describe("grownFrames", () => {
  const before = new Map([["a", { width: 640, height: 300 }], ["b", { width: 640, height: 300 }]]);

  it("names a frame that is new or larger in either direction, and not one that shrank or stayed", () => {
    const frames = [frame("a", 0, 400), frame("b", 0, 200), frame("c", 0), frame("d", 0, 300, 0, 800)];

    assert.deepEqual(grownFrames(before, frames), ["a", "c", "d"]);
    assert.deepEqual(grownFrames(before, [frame("a", 0), frame("b", 0)]), []);
  });
});
