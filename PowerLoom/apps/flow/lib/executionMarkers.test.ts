import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { DiagramConnector } from "@/models/DiagramConnector";
import { blockedReasonsOf, gatesBesideCards, gatesOnLines, heldReasonsOf, personTaskOf } from "./executionMarkers";

const line = (id: string, from: string, to: string, kind: DiagramConnector["kind"] = "required"): DiagramConnector => ({ id, kind, from, to, path: "", midpoint: { x: 150, y: 60 }, bounds: { x: 100, y: 40, width: 100, height: 40 } });

describe("heldReasonsOf", () => {
  it("keeps the dispatcher's other reasons, not the waits the connections show", () => {
    assert.deepEqual(heldReasonsOf({ heldBy: ["Waiting for you: HT-1-001", "Waiting for HT-1-001", "Waiting for access: AR-3", "provider limit"] }), ["Waiting for access: AR-3", "provider limit"]);
    assert.deepEqual(heldReasonsOf({}), []);
    assert.deepEqual(heldReasonsOf(undefined), []);
  });
});

describe("gatesBesideCards", () => {
  it("puts the gate of a step no connection carries beside its card, and leaves the ones on a line there", () => {
    const steps = [{ nodeId: "demo", awaitsApproval: "HT-1-002" }, { nodeId: "build", heldBy: ["Waiting for you: Q-1-004"] }, { nodeId: "docs" }];
    const gates = gatesOnLines([line("e1", "plan", "build")], new Map(steps.map((step) => [step.nodeId, step])));

    assert.deepEqual([...gatesBesideCards(steps, gates)], [["demo", "HT-1-002"]]);
  });
});

describe("blockedReasonsOf", () => {
  it("gives every reason of a blocked step, and null for one that isn't blocked", () => {
    assert.deepEqual(blockedReasonsOf({ status: "blocked", heldBy: ["Waiting for you: HT-1-002", "no repo"] }), ["Waiting for you: HT-1-002", "no repo"]);
    assert.deepEqual(blockedReasonsOf({ status: "blocked" }), []);
    assert.equal(blockedReasonsOf({ status: "open", heldBy: ["provider limit"] }), null);
    assert.equal(blockedReasonsOf(undefined), null);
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

describe("personTaskOf", () => {
  it("takes the review a step depends on, else the first task its waiting-for-you hold names", () => {
    assert.equal(personTaskOf({ awaitsApproval: "HT-1-003", heldBy: ["Waiting for you: Q-1-001"] }), "HT-1-003");
    assert.equal(personTaskOf({ heldBy: ["provider limit", "Waiting for you: Q-1-001, HT-1-002"] }), "Q-1-001");
    assert.equal(personTaskOf({ heldBy: ["provider limit"] }), undefined);
    assert.equal(personTaskOf(undefined), undefined);
  });
});

describe("a person's task named in a plain waiting-for hold (FX-056)", () => {
  const steps = new Map([
    ["refine", { heldBy: ["Waiting for AT-1, Q-1, Q-2"], waitsOnPeople: ["Q-1", "Q-2"] }],
    ["research", { heldBy: ["Waiting for Q-3"], waitsOnPeople: ["Q-3"] }],
    ["build", { heldBy: ["Waiting for RT-1, AT-1"] }],
  ]);

  it("gates a later step on the line into it", () => {
    const gates = gatesOnLines([line("e1", "refine", "research")], steps);

    assert.deepEqual(gates.map((gate) => [gate.id, gate.reviewId]), [["e1:research", "Q-3"]]);
  });

  it("puts the first step's question beside its card when its only line carries another gate", () => {
    const gates = gatesOnLines([line("e1", "refine", "research")], steps);
    const list = [{ nodeId: "refine", ...steps.get("refine") }, { nodeId: "research", ...steps.get("research") }];

    assert.deepEqual([...gatesBesideCards(list, gates)], [["refine", "Q-1"]]);
  });

  it("gates a first step on its outgoing line when that line carries no other gate", () => {
    const gates = gatesOnLines([line("e1", "refine", "build")], steps);

    assert.deepEqual(gates.map((gate) => [gate.id, gate.reviewId]), [["e1:refine", "Q-1"]]);
  });

  it("draws every gate at its own connection", () => {
    const gates = gatesOnLines([line("e1", "refine", "research"), line("e2", "research", "build")], steps);
    const connectors = gates.map((gate) => gate.id.split(":")[0]);

    assert.equal(new Set(connectors).size, gates.length);
  });

  it("puts no gate on a step that waits for step tasks only", () => {
    const gates = gatesOnLines([line("e1", "research", "build")], steps);

    assert.equal(gates.some((gate) => gate.nodeId === "build"), false);
    assert.equal(personTaskOf(steps.get("build")), undefined);
  });
});
