import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { flowRunConfigOf } from "./flowRunConfig";
import { callNodeFor, type FlowDefinition } from "./models/FlowDefinition";

const at = { x: 0, y: 0 };

// plan → build (required) → review (required); plan → scout (optional); review → build (optional, a hand-back loop).
const definition: FlowDefinition = {
  nodes: [
    { id: "plan", type: "agent", agent: "planner", kind: "planning", title: "Plan", position: at },
    { id: "build", type: "agent", agent: "builder", kind: "implement", title: "Build", position: at, approval: "auto" },
    { id: "review", type: "agent", agent: "reviewer", kind: "review", title: "Review", position: at },
    { id: "scout", type: "agent", agent: "scout", kind: "research", title: "Research", position: at },
  ],
  edges: [
    { id: "e1", from: "plan", to: "build", kind: "required" },
    { id: "e2", from: "build", to: "review", kind: "required" },
    { id: "e3", from: "plan", to: "scout", kind: "optional" },
    { id: "e4", from: "review", to: "build", kind: "optional" },
  ],
  loops: [{ closingEdge: "e4" }],
};

const node = (id: string) => definition.nodes.find((candidate) => candidate.id === id)!;

describe("flowRunConfigOf", () => {
  it("lists a node's required then optional calls, and must-hand-off the required ones", () => {
    assert.deepEqual(flowRunConfigOf(definition, node("plan")), { approval: "ask", createTasks: ["implement", "research"], mustHandOff: ["implement"] });
  });

  it("adds the kinds of the required predecessors as hand-back and takes the node's own approval", () => {
    assert.deepEqual(flowRunConfigOf(definition, node("build")), { approval: "auto", createTasks: ["review", "planning"], mustHandOff: ["review"], loop: { round: 1, max: 3, decider: false } });
  });

  it("gives a node with no calls only the hand-back kinds and no required call", () => {
    assert.deepEqual(flowRunConfigOf(definition, node("scout")), { approval: "ask", createTasks: [], mustHandOff: [] });
    assert.deepEqual(flowRunConfigOf(definition, node("review")), { approval: "ask", createTasks: ["implement"], mustHandOff: [], loop: { round: 1, max: 3, decider: true } });
  });

  it("records the round of a loop node, and takes the call back into the entry from the deciding node in the last round only", () => {
    assert.deepEqual(flowRunConfigOf(definition, node("review"), 2), { approval: "ask", createTasks: ["implement"], mustHandOff: [], loop: { round: 2, max: 3, decider: true } });
    assert.deepEqual(flowRunConfigOf(definition, node("review"), 3), { approval: "ask", createTasks: [], mustHandOff: [], loop: { round: 3, max: 3, decider: true } });
    assert.deepEqual(flowRunConfigOf(definition, node("build"), 3).createTasks, ["review", "planning"]);
    assert.deepEqual(flowRunConfigOf({ ...definition, loops: [{ closingEdge: "e4", max: 2 }] }, node("review"), 2).createTasks, []);
  });

  it("gives a node outside every loop no loop", () => {
    assert.equal("loop" in flowRunConfigOf(definition, node("plan")), false);
  });
});

describe("callNodeFor", () => {
  it("finds the node of that kind the creating node calls, required or optional", () => {
    assert.equal(callNodeFor(definition, "plan", "implement")?.id, "build");
    assert.equal(callNodeFor(definition, "plan", "research")?.id, "scout");
    assert.equal(callNodeFor(definition, "plan", "review"), null);
    assert.equal(callNodeFor(definition, "review", "implement")?.id, "build");
  });
});
