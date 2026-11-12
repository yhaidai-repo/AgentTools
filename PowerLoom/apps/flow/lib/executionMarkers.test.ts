import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { DiagramConnector } from "@/models/DiagramConnector";
import { gatesOnLines, heldReasonsOf } from "./executionMarkers";

const line = (id: string, from: string, to: string, kind: DiagramConnector["kind"] = "required"): DiagramConnector => ({ id, kind, from, to, x1: 100, y1: 40, x2: 200, y2: 80 });

describe("heldReasonsOf", () => {
  it("keeps the dispatcher's other reasons, not the waits the connections show", () => {
    assert.deepEqual(heldReasonsOf({ heldBy: ["Waiting for you: HT-1-001", "Waiting for HT-1-001", "Waiting for access: AR-3", "provider limit"] }), ["Waiting for access: AR-3", "provider limit"]);
    assert.deepEqual(heldReasonsOf({}), []);
    assert.deepEqual(heldReasonsOf(undefined), []);
  });
});

describe("gatesOnLines", () => {
  it("puts a gate on each required connection into a step that waits for a person's task", () => {
    const steps = new Map([["build", { awaitsApproval: "HT-1-003" }], ["docs", {}]]);
    const gates = gatesOnLines([line("e1", "plan", "build"), line("e2", "build", "docs"), line("e3", "plan", "build", "optional")], steps);

    assert.deepEqual(gates, [{ id: "e1:build", nodeId: "build", reviewId: "HT-1-003", x: 150, y: 60 }]);
  });

  it("puts the gate of a first step, which nothing feeds, on its required connections out", () => {
    const steps = new Map([["plan", { awaitsApproval: "HT-1-001" }]]);
    const gates = gatesOnLines([line("e1", "plan", "build"), line("e2", "plan", "research", "optional")], steps);

    assert.deepEqual(gates.map((gate) => gate.id), ["e1:plan"]);
  });
});
