import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { DiagramConnector } from "@/models/DiagramConnector";
import { gatedByLine, gatesOnLines, heldReasonsOf } from "./executionMarkers";

const line = (id: string, to: string, kind: DiagramConnector["kind"] = "required"): DiagramConnector => ({ id, kind, to, x1: 100, y1: 40, x2: 200, y2: 80 });

describe("heldReasonsOf", () => {
  it("keeps the dispatcher's reasons but the one waiting for a person", () => {
    assert.deepEqual(heldReasonsOf({ heldBy: ["Waiting for you: HT-1-001", "provider limit"] }), ["provider limit"]);
    assert.deepEqual(heldReasonsOf({}), []);
    assert.deepEqual(heldReasonsOf(undefined), []);
  });
});

describe("gatesOnLines", () => {
  it("puts a gate at the middle of each required connection into a step that waits for a review", () => {
    const steps = new Map([["build", { awaitsApproval: "HT-1-003" }], ["docs", {}]]);
    const gates = gatesOnLines([line("e1", "build"), line("e2", "docs"), line("e3", "build", "optional")], steps);

    assert.deepEqual(gates, [{ id: "e1", nodeId: "build", reviewId: "HT-1-003", x: 150, y: 60 }]);
    assert.deepEqual([...gatedByLine(gates)], ["build"]);
  });
});
