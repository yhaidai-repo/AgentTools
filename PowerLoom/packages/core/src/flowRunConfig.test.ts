import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { flowRunConfigOf } from "./flowRunConfig";
import { callNodeFor, callsOf, flowDefinitionProblems, type FlowDefinition } from "./models/FlowDefinition";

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

// The entry (coordinate) is last on the canvas. It may call build, scout, build-2 (implement, like build) and advise, one of those
// edges saying required (no order in an orchestrated flow); o1 to o3 carry the call settings of earlier versions, o4 a live mode.
// build → review → build is a circle of workers' edges with a loop setting, which an orchestrated flow never reads.
const orchestrated: FlowDefinition = {
  kind: "orchestrated",
  approval: "auto",
  nodes: [
    { id: "build", type: "agent", agent: "builder", kind: "implement", title: "Build", position: at },
    { id: "build-2", type: "agent", agent: "builder", kind: "implement", title: "Build again", position: at },
    { id: "review", type: "agent", agent: "reviewer", kind: "review", title: "Review", position: at },
    { id: "scout", type: "agent", agent: "scout", kind: "research", title: "Research", position: at },
    { id: "advise", type: "agent", agent: "advisor", kind: "advice", title: "Advise", position: at },
    { id: "coordinate", type: "agent", agent: "coordinator", kind: "coordination", title: "Coordinate", position: at, entry: true },
  ],
  edges: [
    { id: "o1", from: "coordinate", to: "build", kind: "required", mode: "task" },
    { id: "o2", from: "coordinate", to: "scout", kind: "optional", mode: "task", maxCalls: 2 },
    { id: "o3", from: "coordinate", to: "build-2", kind: "optional", mode: "task" },
    { id: "o4", from: "coordinate", to: "advise", kind: "required", mode: "live" },
    { id: "o5", from: "build", to: "review", kind: "required" },
    { id: "o6", from: "review", to: "build", kind: "optional" },
  ],
  loops: [{ closingEdge: "o6" }],
};

const orchestratedNode = (id: string) => orchestrated.nodes.find((candidate) => candidate.id === id)!;

describe("flowRunConfigOf in an orchestrated flow", () => {
  it("lets the entry create the kinds of every worker it may call, each once, and hand off to none, whatever its edges carry", () => {
    assert.deepEqual(flowDefinitionProblems(orchestrated), []);
    assert.deepEqual(flowRunConfigOf(orchestrated, orchestratedNode("coordinate")), { approval: "auto", createTasks: ["implement", "research", "advice"], mustHandOff: [] });
  });

  it("gives an entry nothing to create when it may call no worker", () => {
    const alone: FlowDefinition = { ...orchestrated, edges: [] };

    assert.deepEqual(flowRunConfigOf(alone, orchestratedNode("coordinate")), { approval: "auto", createTasks: [], mustHandOff: [] });
  });

  it("lets no worker create, hand off or hand back anything, whatever edges lead into or out of it", () => {
    for (const id of ["build", "build-2", "review", "scout", "advise"]) {
      assert.deepEqual(flowRunConfigOf(orchestrated, orchestratedNode(id)), { approval: "auto", createTasks: [], mustHandOff: [] }, id);
    }
  });

  it("keeps no loop or round, even with a loop setting over a circle of its workers' edges", () => {
    assert.deepEqual(flowRunConfigOf(orchestrated, orchestratedNode("review"), 3), { approval: "auto", createTasks: [], mustHandOff: [] });
    assert.deepEqual(flowRunConfigOf(orchestrated, orchestratedNode("build"), 2), { approval: "auto", createTasks: [], mustHandOff: [] });
  });

  it("lets the entry create the same kinds whatever order the edges are in, with no call it must make", () => {
    const reordered: FlowDefinition = { ...orchestrated, edges: [...orchestrated.edges].reverse() };
    const kindsOf = (definition: FlowDefinition) => [...flowRunConfigOf(definition, orchestratedNode("coordinate")).createTasks!].sort();

    assert.deepEqual(kindsOf(reordered), kindsOf(orchestrated));
    assert.deepEqual(flowRunConfigOf(reordered, orchestratedNode("coordinate")).mustHandOff, []);
  });

  it("gives no node of a flow of an unknown kind anything to create", () => {
    const unknown = { ...orchestrated, kind: "parallel" } as unknown as FlowDefinition;

    assert.deepEqual(flowRunConfigOf(unknown, orchestratedNode("coordinate")), { approval: "auto", createTasks: [], mustHandOff: [] });
    assert.deepEqual(flowRunConfigOf(unknown, orchestratedNode("build")), { approval: "auto", createTasks: [], mustHandOff: [] });
  });

  it("keeps a fixed flow's config for every node and round, whether it says fixed or leaves its kind out, and ignores an entry marker there", () => {
    const fixed: FlowDefinition = { ...definition, kind: "fixed" };
    const marked: FlowDefinition = { ...definition, nodes: definition.nodes.map((candidate) => (candidate.id === "review" ? { ...candidate, entry: true } : candidate)) };

    for (const { id } of definition.nodes) {
      for (const round of [1, 2, 3]) {
        assert.deepEqual(flowRunConfigOf(fixed, node(id), round), flowRunConfigOf(definition, node(id), round), `${id} round ${round}`);
        assert.deepEqual(flowRunConfigOf(marked, node(id), round), flowRunConfigOf(definition, node(id), round), `${id} round ${round}`);
      }
    }
  });
});

describe("callsOf and callNodeFor by kind", () => {
  it("make each permission of an orchestrated flow's entry a call it may make, never one it must, and give its workers none", () => {
    assert.deepEqual(callsOf(orchestrated, "coordinate"), [
      { node: orchestratedNode("build"), required: false },
      { node: orchestratedNode("scout"), required: false },
      { node: orchestratedNode("build-2"), required: false },
      { node: orchestratedNode("advise"), required: false },
    ]);
    assert.deepEqual(callsOf(orchestrated, "build"), []);
    assert.deepEqual(callsOf(orchestrated, "review"), []);
  });

  it("find in an orchestrated flow any worker the entry may call, the first of its kind, never a worker's call", () => {
    assert.equal(callNodeFor(orchestrated, "coordinate", "implement")?.id, "build");
    assert.equal(callNodeFor(orchestrated, "coordinate", "research")?.id, "scout");
    assert.equal(callNodeFor(orchestrated, "coordinate", "advice")?.id, "advise");
    assert.equal(callNodeFor(orchestrated, "coordinate", "review"), null);
    assert.equal(callNodeFor(orchestrated, "build", "review"), null);
    assert.equal(callNodeFor(orchestrated, "review", "implement"), null);
  });

  it("keep a fixed flow's calls, whether it says fixed or leaves its kind out", () => {
    const fixed: FlowDefinition = { ...definition, kind: "fixed" };

    for (const { id } of definition.nodes) {
      assert.deepEqual(callsOf(fixed, id), callsOf(definition, id), id);
    }
  });
});
