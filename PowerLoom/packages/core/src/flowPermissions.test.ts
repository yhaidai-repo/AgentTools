import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { permissionsOf } from "./flowPermissions";
import type { ApprovalMode } from "./models/ApprovalMode";
import { flowDefinitionProblems, type FlowAgentNode, type FlowDefinition, type FlowEdge } from "./models/FlowDefinition";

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
    { id: "e1", from: "coordinate", to: "build", kind: "required", maxCalls: 7, mode: "task", approval: "auto" },
    { id: "e2", from: "coordinate", to: "review", kind: "optional", maxCalls: 1, mode: "live", approval: "ask" },
    { id: "e3", from: "coordinate", to: "scout", kind: "optional" },
    { id: "e4", from: "review", to: "build", kind: "required" },
  ],
};

function flow(edges: FlowEdge[], approval?: ApprovalMode, nodes: FlowAgentNode[] = [coordinate, build, review]): FlowDefinition {
  return { kind: "orchestrated", nodes, edges, ...(approval ? { approval } : {}) };
}

describe("permissionsOf", () => {
  it("gives the entry one permission per edge out of it, in edge order, each with its own limits", () => {
    assert.deepEqual(flowDefinitionProblems(orchestrated), []);
    assert.deepEqual(permissionsOf(orchestrated, "coordinate"), [
      { edgeId: "e1", node: build, maxCalls: 7, mode: "task", approval: "auto" },
      { edgeId: "e2", node: review, maxCalls: 1, mode: "live", approval: "ask" },
      { edgeId: "e3", node: scout, maxCalls: 5, mode: "live", approval: "auto" },
    ]);
  });

  it("fills in what an edge leaves out: 5 messages per Coordinator run, a live session and the flow's approval, ask when the flow has none", () => {
    const plain: FlowEdge = { id: "e1", from: "coordinate", to: "build", kind: "optional" };

    assert.deepEqual(permissionsOf(flow([plain]), "coordinate"), [{ edgeId: "e1", node: build, maxCalls: 5, mode: "live", approval: "ask" }]);
    assert.deepEqual(permissionsOf(flow([plain], "ask"), "coordinate"), [{ edgeId: "e1", node: build, maxCalls: 5, mode: "live", approval: "ask" }]);
    assert.deepEqual(permissionsOf(flow([plain], "auto"), "coordinate"), [{ edgeId: "e1", node: build, maxCalls: 5, mode: "live", approval: "auto" }]);
  });

  it("keeps edges apart that lead to the same worker, or to workers of the same kind, with equal settings", () => {
    const buildAgain: FlowAgentNode = { ...build, id: "build-2", title: "Build again" };
    const edges: FlowEdge[] = [
      { id: "a", from: "coordinate", to: "build", kind: "optional", maxCalls: 3, mode: "task", approval: "auto" },
      { id: "b", from: "coordinate", to: "build", kind: "optional", maxCalls: 3, mode: "task", approval: "auto" },
      { id: "c", from: "coordinate", to: "build-2", kind: "optional", maxCalls: 3, mode: "task", approval: "auto" },
    ];
    const twice = flow(edges, "auto", [coordinate, build, buildAgain]);

    assert.deepEqual(flowDefinitionProblems(twice), []);
    assert.deepEqual(permissionsOf(twice, "coordinate"), [
      { edgeId: "a", node: build, maxCalls: 3, mode: "task", approval: "auto" },
      { edgeId: "b", node: build, maxCalls: 3, mode: "task", approval: "auto" },
      { edgeId: "c", node: buildAgain, maxCalls: 3, mode: "task", approval: "auto" },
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

  it("asks when the flow or the edge asks and is auto only when both are, an edge without its own taking the flow's and a flow without one asking", () => {
    const levels = [undefined, "ask", "auto"] as const;
    const effective = levels.flatMap((flowApproval) => levels.map((edgeApproval) => {
      const edge: FlowEdge = { id: "e1", from: "coordinate", to: "build", kind: "optional", ...(edgeApproval ? { approval: edgeApproval } : {}) };

      return [flowApproval ?? "none", edgeApproval ?? "inherited", permissionsOf(flow([edge], flowApproval), "coordinate")[0]?.approval];
    }));

    assert.deepEqual(effective, [
      ["none", "inherited", "ask"],
      ["none", "ask", "ask"],
      ["none", "auto", "ask"],
      ["ask", "inherited", "ask"],
      ["ask", "ask", "ask"],
      ["ask", "auto", "ask"],
      ["auto", "inherited", "auto"],
      ["auto", "ask", "ask"],
      ["auto", "auto", "auto"],
    ]);
  });

  it("lets no node's own approval, kept only for flows saved with it, turn an ask into an auto", () => {
    const autoNodes: FlowAgentNode[] = [{ ...coordinate, approval: "auto" }, { ...build, approval: "auto" }];
    const inherited: FlowEdge = { id: "e1", from: "coordinate", to: "build", kind: "optional" };
    const asking: FlowEdge = { ...inherited, approval: "ask" };

    assert.equal(permissionsOf(flow([inherited], undefined, autoNodes), "coordinate")[0]?.approval, "ask");
    assert.equal(permissionsOf(flow([inherited], "ask", autoNodes), "coordinate")[0]?.approval, "ask");
    assert.equal(permissionsOf(flow([asking], "auto", autoNodes), "coordinate")[0]?.approval, "ask");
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
