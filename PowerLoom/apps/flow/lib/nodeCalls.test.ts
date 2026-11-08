import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applyEdgeChanges } from "@xyflow/react";
import { flowRunConfigOf } from "@powerloom/core/src/flowRunConfig";
import { flowDefinitionProblems } from "@powerloom/core/src/models/FlowDefinition";
import type { CallState } from "@/models/CallState";
import type { CanvasGraph } from "@/models/CanvasGraph";
import type { FlowAgent } from "@/models/FlowAgent";
import type { FlowEdge, SavedDefinition } from "@/models/FlowDefinition";
import type { PipelineFrame } from "@/models/PipelineFrame";
import { callRows, prefilledCalls, selectedAgentNode, withCall } from "./nodeCalls";
import { agentNode, childrenOf, flattenPipelines, openPipelines, pipelineDefinition } from "./workspace";

const planner = flowAgent("planner", ["planning"], ["implementation"]);
const builder = flowAgent("builder", ["implementation"], ["review"]);
const reviewer = flowAgent("reviewer", ["review"], []);
const palette = [planner, builder, reviewer];

const saved: SavedDefinition = {
  nodes: [
    { id: "plan", type: "agent", agent: "planner", kind: "planning", title: "{kind} for {flow}", runs: 1, position: { x: 40, y: 40 } },
    { id: "build", type: "agent", agent: "builder", kind: "implementation", title: "{kind} for {flow}", runs: 1, position: { x: 320, y: 40 } },
  ],
  edges: [{ id: "e1", from: "plan", to: "build", kind: "optional" }],
};

function flowAgent(id: string, handles: string[], canAssign: string[]): FlowAgent {
  return { id, label: id, description: "", enabled: true, handles, canAssign };
}

function canvasOf(definition: SavedDefinition = saved): { graph: CanvasGraph; frame: PipelineFrame } {
  const looks = new Map(palette.map((agent) => [agent.id, { label: agent.label, handles: agent.handles }]));
  const opened = openPipelines([{ id: "FL-001", name: "F", definition, position: null }], looks);
  const { nodes, edges } = flattenPipelines(opened);

  return { graph: { nodes, edges }, frame: opened[0].frame };
}

function storedOf(graph: CanvasGraph, frame: PipelineFrame): SavedDefinition {
  return pipelineDefinition("FL-001", graph.nodes, graph.edges, frame);
}

function states(graph: CanvasGraph, nodeId: string): Record<string, CallState> {
  return Object.fromEntries(callRows(palette, nodeId, graph).map((row) => [row.agent.id, row.state]));
}

describe("a node's calls", () => {
  it("list every agent, each Off, Optional or Required as the edges leaving the node say", () => {
    const { graph } = canvasOf({ ...saved, edges: [{ id: "e1", from: "plan", to: "build", kind: "required" }] });

    assert.deepEqual(states(graph, "FL-001/plan"), { planner: "off", builder: "required", reviewer: "off" });
    assert.deepEqual(states(graph, "FL-001/build"), { planner: "off", builder: "off", reviewer: "off" });
  });

  it("read an edge toggled on the canvas: the panel and the edges are one state", () => {
    const { graph } = canvasOf();
    const toggled: CanvasGraph = { ...graph, edges: graph.edges.map((edge): FlowEdge => ({ ...edge, data: { kind: "required" } })) };

    assert.equal(states(graph, "FL-001/plan").builder, "optional");
    assert.equal(states(toggled, "FL-001/plan").builder, "required");
  });

  it("switch an existing edge in place, so the edge keeps its id and the stored form only changes its kind", () => {
    const { graph, frame } = canvasOf();
    const changed = withCall(graph, "FL-001/plan", builder, "required");

    assert.equal(states(changed, "FL-001/plan").builder, "required");
    assert.equal(changed.edges[0].id, graph.edges[0].id);
    assert.deepEqual(storedOf(changed, frame).edges, [{ id: "e1", from: "plan", to: "build", kind: "required" }]);
  });

  it("show Off once the edge is removed on the canvas (Delete or Backspace): React Flow reports it as a remove change", () => {
    const { graph, frame } = canvasOf();
    const removed: CanvasGraph = { ...graph, edges: applyEdgeChanges([{ type: "remove", id: graph.edges[0].id }], graph.edges) };

    assert.equal(states(graph, "FL-001/plan").builder, "optional");
    assert.equal(states(removed, "FL-001/plan").builder, "off");
    assert.deepEqual(storedOf(removed, frame).edges, []);
  });

  it("keep another call of the node when only one edge is removed on the canvas", () => {
    const { graph } = canvasOf();
    const twoCalls = withCall(graph, "FL-001/plan", reviewer, "optional");
    const removed: CanvasGraph = { ...twoCalls, edges: applyEdgeChanges([{ type: "remove", id: graph.edges[0].id }], twoCalls.edges) };

    assert.deepEqual(states(removed, "FL-001/plan"), { planner: "off", builder: "off", reviewer: "optional" });
  });

  it("remove the edges of an agent set to Off", () => {
    const { graph, frame } = canvasOf();
    const changed = withCall(graph, "FL-001/plan", builder, "off");

    assert.equal(states(changed, "FL-001/plan").builder, "off");
    assert.deepEqual(storedOf(changed, frame).edges, []);
  });

  it("connect to the card of an agent the pipeline already has, without adding a card", () => {
    const { graph } = canvasOf();
    const changed = withCall(graph, "FL-001/build", planner, "optional");
    const edge = changed.edges.find((candidate) => candidate.source === "FL-001/build");

    assert.equal(changed.nodes.length, graph.nodes.length);
    assert.equal(edge?.target, "FL-001/plan");
    assert.equal(edge?.data?.kind, "optional");
  });

  it("add a card, inside the pipeline and clear of the others, for an agent it has none of", () => {
    const { graph } = canvasOf();
    const changed = withCall(graph, "FL-001/plan", reviewer, "required");
    const created = childrenOf(changed.nodes, "FL-001").find((node) => node.data.agentId === "reviewer");
    const edge = changed.edges.find((candidate) => candidate.target === created?.id);

    assert.equal(created?.data.kind, "review");
    assert.equal(created?.parentId, "FL-001");
    assert.equal(edge?.source, "FL-001/plan");
    assert.equal(edge?.data?.kind, "required");
    assert.ok(childrenOf(graph.nodes, "FL-001").every((node) => node.position.x !== created?.position.x || node.position.y !== created?.position.y));
  });

  it("let a node call a second card of its own agent", () => {
    const { graph } = canvasOf();
    const changed = withCall(graph, "FL-001/plan", planner, "optional");
    const planners = childrenOf(changed.nodes, "FL-001").filter((node) => node.data.agentId === "planner");

    assert.equal(planners.length, 2);
    assert.equal(changed.edges.some((edge) => edge.source === "FL-001/plan" && planners.some((card) => card.id === edge.target && card.id !== "FL-001/plan")), true);
  });

  it("leave the graph alone for a node that is not on the canvas", () => {
    const { graph } = canvasOf();

    assert.equal(withCall(graph, "FL-001/missing", builder, "required"), graph);
  });
});

describe("the stored form", () => {
  it("is the edges as before, and the run config reads the panel's Required and Optional from them", () => {
    const { graph, frame } = canvasOf();
    const changed = withCall(withCall(graph, "FL-001/plan", builder, "required"), "FL-001/plan", reviewer, "optional");
    const definition = storedOf(changed, frame);
    const config = flowRunConfigOf(definition, definition.nodes[0]);

    assert.deepEqual(definition.edges.map((edge) => [edge.from, edge.kind]), [["plan", "required"], ["plan", "optional"]]);
    assert.deepEqual(config.mustHandOff, ["implementation"]);
    assert.deepEqual(config.createTasks, ["implementation", "review"]);
  });

  it("keeps the save rule: a required call out of a node only optional edges lead into is refused", () => {
    const { graph, frame } = canvasOf();
    const changed = withCall(graph, "FL-001/build", reviewer, "required");

    assert.equal(flowDefinitionProblems(storedOf(changed, frame)).length, 1);
  });
});

describe("a dropped card", () => {
  it("starts with optional calls to the cards of its pipeline that its agent may create (canAssign)", () => {
    const { graph } = canvasOf();
    const dropped = agentNode("FL-001", planner, { x: 0, y: 200 });
    const calls = prefilledCalls("FL-001", dropped, planner, childrenOf(graph.nodes, "FL-001"));

    assert.deepEqual(calls.map((edge) => [edge.source, edge.target, edge.data?.kind]), [[dropped.id, "FL-001/build", "optional"]]);
  });

  it("starts with no calls when its agent may create nothing here", () => {
    const { graph } = canvasOf();
    const dropped = agentNode("FL-001", reviewer, { x: 0, y: 200 });

    assert.deepEqual(prefilledCalls("FL-001", dropped, reviewer, childrenOf(graph.nodes, "FL-001")), []);
  });
});

describe("the selected card", () => {
  it("is the one agent card selected; none for no card, a frame or several", () => {
    const { graph } = canvasOf();
    const select = (...ids: string[]) => graph.nodes.map((node) => ({ ...node, selected: ids.includes(node.id) }));

    assert.equal(selectedAgentNode(select("FL-001/plan"))?.id, "FL-001/plan");
    assert.equal(selectedAgentNode(select()), null);
    assert.equal(selectedAgentNode(select("FL-001")), null);
    assert.equal(selectedAgentNode(select("FL-001/plan", "FL-001/build")), null);
  });
});
