import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { handOffsOf, isWorkerNode, permissionsOf, workerNodeIdsOf } from "./flowPermissions";
import type { ApprovalMode } from "./models/ApprovalMode";
import { flowApprovalOf, flowDefinitionProblems, type FlowAgentNode, type FlowDefinition, type FlowEdge } from "./models/FlowDefinition";

const at = { x: 0, y: 0 };
const coordinate: FlowAgentNode = { id: "coordinate", type: "agent", agent: "coordinator", kind: "coordination", title: "Coordinate", position: at, entry: true };
const build: FlowAgentNode = { id: "build", type: "agent", agent: "builder", kind: "implement", title: "Build", position: at };
const review: FlowAgentNode = { id: "review", type: "agent", agent: "reviewer", kind: "review", title: "Review", position: at };
const scout: FlowAgentNode = { id: "scout", type: "agent", agent: "scout", kind: "research", title: "Research", position: at };
const audit: FlowAgentNode = { id: "audit", type: "agent", agent: "auditor", kind: "audit", title: "Audit", position: at };

// The entry is last on the canvas. e1 and e2 carry the call settings of earlier versions, e3 none; e4 is a worker's edge
// (review → build), and no edge reaches audit.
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
  it("gives the entry one permission per edge on a path from it, nearest first, with no call settings, whatever an edge was saved with", () => {
    assert.deepEqual(flowDefinitionProblems(orchestrated), []);
    assert.deepEqual(permissionsOf(orchestrated, "coordinate"), [
      { edgeId: "e1", from: "coordinate", node: build },
      { edgeId: "e2", from: "coordinate", node: review },
      { edgeId: "e3", from: "coordinate", node: scout },
      { edgeId: "e4", from: "review", node: build },
    ]);
  });

  it("reaches a node two edges away, whatever the canvas order, and no node a path from the entry doesn't lead to", () => {
    const chain = flow([
      { id: "c2", from: "build", to: "review", kind: "optional" },
      { id: "c1", from: "coordinate", to: "build", kind: "optional" },
      { id: "c3", from: "audit", to: "scout", kind: "optional" },
    ], "auto", [coordinate, build, review, scout, audit]);

    assert.deepEqual(permissionsOf(chain, "coordinate").map((permission) => [permission.edgeId, permission.from, permission.node.id]), [["c1", "coordinate", "build"], ["c2", "build", "review"]]);
    assert.deepEqual(handOffsOf(chain, "build").map((permission) => permission.node.id), ["review"]);
    assert.deepEqual(handOffsOf(chain, "audit"), []);
    assert.deepEqual(handOffsOf(chain, "coordinate"), []);
  });

  it("follows a cycle of worker edges once and never leads back into the entry", () => {
    const circle = flow([
      { id: "a", from: "coordinate", to: "build", kind: "optional" },
      { id: "b", from: "build", to: "review", kind: "optional" },
      { id: "c", from: "review", to: "build", kind: "optional" },
      { id: "d", from: "review", to: "coordinate", kind: "optional" },
    ]);

    assert.deepEqual(permissionsOf(circle, "coordinate").map((permission) => permission.edgeId), ["a", "b", "c"]);
  });

  it("keeps edges apart that lead to the same worker, or to workers of the same kind", () => {
    const buildAgain: FlowAgentNode = { ...build, id: "build-2", title: "Build again" };
    const edges: FlowEdge[] = [
      { id: "a", from: "coordinate", to: "build", kind: "optional" },
      { id: "b", from: "coordinate", to: "build", kind: "optional" },
      { id: "c", from: "coordinate", to: "build-2", kind: "optional" },
    ];
    const twice = flow(edges, "auto", [coordinate, build, buildAgain]);

    assert.deepEqual(flowDefinitionProblems(twice), []);
    assert.deepEqual(permissionsOf(twice, "coordinate"), [
      { edgeId: "a", from: "coordinate", node: build },
      { edgeId: "b", from: "coordinate", node: build },
      { edgeId: "c", from: "coordinate", node: buildAgain },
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

    assert.deepEqual(permissionsOf(reordered, "coordinate").map((permission) => permission.edgeId), ["e3", "e2", "e1", "e4"]);
    assert.deepEqual(byEdge(reordered), byEdge(orchestrated));
  });

  it("grants nothing from a worker, whatever edges lead out of it, from a node no edge reaches or from a node the flow doesn't have", () => {
    assert.deepEqual(permissionsOf(orchestrated, "review"), []);
    assert.deepEqual(permissionsOf(orchestrated, "build"), []);
    assert.deepEqual(permissionsOf(orchestrated, "audit"), []);
    assert.deepEqual(handOffsOf(orchestrated, "audit"), []);
    assert.deepEqual(permissionsOf(orchestrated, "nowhere"), []);
  });

  it("lets the entry not call itself through an edge back into it, which a save refuses", () => {
    const backIntoEntry: FlowDefinition = { ...orchestrated, edges: [...orchestrated.edges, { id: "e5", from: "coordinate", to: "coordinate", kind: "optional", mode: "task" }] };

    assert.deepEqual(permissionsOf(backIntoEntry, "coordinate").map((permission) => permission.edgeId), ["e1", "e2", "e3", "e4"]);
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
