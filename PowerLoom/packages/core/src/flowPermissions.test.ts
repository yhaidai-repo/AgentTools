import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isWorkerNode, permissionsOf, workerNodeIdsOf } from "./flowPermissions";
import type { ApprovalMode } from "./models/ApprovalMode";
import { flowApprovalOf, flowDefinitionProblems, type FlowAgentNode, type FlowDefinition, type FlowEdge } from "./models/FlowDefinition";

const at = { x: 0, y: 0 };
const coordinate: FlowAgentNode = { id: "coordinate", type: "agent", agent: "coordinator", kind: "coordination", title: "Coordinate", position: at, entry: true };
const build: FlowAgentNode = { id: "build", type: "agent", agent: "builder", kind: "implement", title: "Build", position: at };
const review: FlowAgentNode = { id: "review", type: "agent", agent: "reviewer", kind: "review", title: "Review", position: at };
const scout: FlowAgentNode = { id: "scout", type: "agent", agent: "scout", kind: "research", title: "Research", position: at };
const audit: FlowAgentNode = { id: "audit", type: "agent", agent: "auditor", kind: "audit", title: "Audit", position: at };

// The entry is last on the canvas. e1 and e2 carry their own limits, e3 none; e4 is a worker's edge (review → build), and no edge
// reaches audit.
const orchestrated: FlowDefinition = {
  kind: "orchestrated",
  approval: "auto",
  nodes: [build, review, scout, audit, coordinate],
  edges: [
    { id: "e1", from: "coordinate", to: "build", kind: "required", maxCalls: 7, mode: "task" },
    { id: "e2", from: "coordinate", to: "review", kind: "optional", maxCalls: 1, mode: "live" },
    { id: "e3", from: "coordinate", to: "scout", kind: "optional" },
    { id: "e4", from: "review", to: "build", kind: "required" },
  ],
};

function flow(edges: FlowEdge[], approval?: ApprovalMode, nodes: FlowAgentNode[] = [coordinate, build, review]): FlowDefinition {
  return { kind: "orchestrated", nodes, edges, ...(approval ? { approval } : {}) };
}

describe("isWorkerNode", () => {
  it("is every node of an orchestrated flow but its entry, whether or not an edge reaches it", () => {
    assert.deepEqual(workerNodeIdsOf(orchestrated), ["build", "review", "scout", "audit"]);
    assert.equal(isWorkerNode(orchestrated, "coordinate"), false);
  });

  it("is no node of a fixed flow, or of an orchestrated one without exactly one entry", () => {
    assert.deepEqual(workerNodeIdsOf({ ...orchestrated, kind: "fixed" }), []);
    assert.deepEqual(workerNodeIdsOf(flow([], "auto", [build, review])), []);
  });
});

describe("permissionsOf", () => {
  it("gives the entry one permission per edge out of it, in edge order, each with its own limits", () => {
    assert.deepEqual(flowDefinitionProblems(orchestrated), []);
    assert.deepEqual(permissionsOf(orchestrated, "coordinate"), [
      { edgeId: "e1", node: build, maxCalls: 7, mode: "task" },
      { edgeId: "e2", node: review, maxCalls: 1, mode: "live" },
      { edgeId: "e3", node: scout, maxCalls: 5, mode: "live" },
    ]);
  });

  it("fills in what an edge leaves out: 5 messages per Coordinator run and a live session", () => {
    const plain: FlowEdge = { id: "e1", from: "coordinate", to: "build", kind: "optional" };

    assert.deepEqual(permissionsOf(flow([plain]), "coordinate"), [{ edgeId: "e1", node: build, maxCalls: 5, mode: "live" }]);
  });

  it("keeps edges apart that lead to the same worker, or to workers of the same kind, with equal settings", () => {
    const buildAgain: FlowAgentNode = { ...build, id: "build-2", title: "Build again" };
    const edges: FlowEdge[] = [
      { id: "a", from: "coordinate", to: "build", kind: "optional", maxCalls: 3, mode: "task" },
      { id: "b", from: "coordinate", to: "build", kind: "optional", maxCalls: 3, mode: "task" },
      { id: "c", from: "coordinate", to: "build-2", kind: "optional", maxCalls: 3, mode: "task" },
    ];
    const twice = flow(edges, "auto", [coordinate, build, buildAgain]);

    assert.deepEqual(flowDefinitionProblems(twice), []);
    assert.deepEqual(permissionsOf(twice, "coordinate"), [
      { edgeId: "a", node: build, maxCalls: 3, mode: "task" },
      { edgeId: "b", node: build, maxCalls: 3, mode: "task" },
      { edgeId: "c", node: buildAgain, maxCalls: 3, mode: "task" },
    ]);
  });

  it("grants nothing to an entry without edges, which is a valid flow", () => {
    const alone = flow([]);

    assert.deepEqual(flowDefinitionProblems(alone), []);
    assert.deepEqual(permissionsOf(alone, "coordinate"), []);
  });

  it("gives each edge the same permission whatever order the edges are in", () => {
    const reordered: FlowDefinition = { ...orchestrated, edges: [...orchestrated.edges].reverse() };
    const byEdge = (definition: FlowDefinition) => new Map(permissionsOf(definition, "coordinate").map((permission) => [permission.edgeId, permission]));

    assert.deepEqual(permissionsOf(reordered, "coordinate").map((permission) => permission.edgeId), ["e3", "e2", "e1"]);
    assert.deepEqual(byEdge(reordered), byEdge(orchestrated));
  });

  it("grants nothing from a worker, whatever edges lead out of it, from a node no edge reaches or from a node the flow doesn't have", () => {
    assert.deepEqual(permissionsOf(orchestrated, "review"), []);
    assert.deepEqual(permissionsOf(orchestrated, "build"), []);
    assert.deepEqual(permissionsOf(orchestrated, "audit"), []);
    assert.deepEqual(permissionsOf(orchestrated, "nowhere"), []);
  });

  it("lets no worker call another, and the entry not call itself through an edge back into it, which a save refuses", () => {
    const backIntoEntry: FlowDefinition = { ...orchestrated, edges: [...orchestrated.edges, { id: "e5", from: "coordinate", to: "coordinate", kind: "optional", mode: "task" }] };

    assert.deepEqual(permissionsOf(backIntoEntry, "coordinate").map((permission) => permission.edgeId), ["e1", "e2", "e3"]);
    assert.deepEqual(permissionsOf(backIntoEntry, "review"), []);
  });

  it("gives the flow one mode for every call, ask when it has none, whatever a node still holds", () => {
    const autoNodes: FlowAgentNode[] = [{ ...coordinate, approval: "auto" }, { ...build, approval: "auto" }];

    assert.deepEqual([undefined, "ask" as const, "auto" as const].map((approval) => flowApprovalOf(flow([], approval, autoNodes))), ["ask", "ask", "auto"]);
  });

  it("grants nothing in a fixed flow, one saved without a kind or one of an unknown kind, even from a node marked as the entry", () => {
    const fixed: FlowDefinition = { ...orchestrated, kind: "fixed" };
    const withoutKind: FlowDefinition = { nodes: orchestrated.nodes, edges: orchestrated.edges, approval: orchestrated.approval };
    const unknown = { ...orchestrated, kind: "parallel" } as unknown as FlowDefinition;

    assert.deepEqual(permissionsOf(fixed, "coordinate"), []);
    assert.deepEqual(permissionsOf(withoutKind, "coordinate"), []);
    assert.deepEqual(permissionsOf(unknown, "coordinate"), []);
  });

  it("grants nothing when no node or several are marked as the entry, which a save refuses", () => {
    const edges: FlowEdge[] = [{ id: "e1", from: "coordinate", to: "build", kind: "optional" }];
    const none = flow(edges, "auto", [{ ...coordinate, entry: false }, build]);
    const two = flow(edges, "auto", [coordinate, { ...build, entry: true }]);

    assert.deepEqual(permissionsOf(none, "coordinate"), []);
    assert.deepEqual(permissionsOf(two, "coordinate"), []);
    assert.deepEqual(permissionsOf(two, "build"), []);
  });
});
