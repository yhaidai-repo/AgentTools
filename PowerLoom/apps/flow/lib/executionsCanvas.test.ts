import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ExecutionCardNode } from "@/models/ExecutionCardNode";
import type { FlowAgent } from "@/models/FlowAgent";
import type { SavedDefinition } from "@/models/FlowDefinition";
import type { FlowExecutionList } from "@/models/FlowExecutionList";
import type { PipelineNode } from "@/models/PipelineNode";
import { cardTone, executionCanvasOf, STATION_ROOM } from "./executionsCanvas";
import type { ExecutionView, RunView, StepView } from "./views";
import { FIRST_NODE_SPOT, frameSize, HEADER_HEIGHT, isPipeline, PIPELINE_GAP } from "./workspace";

const agents: FlowAgent[] = [
  { id: "planner", label: "Planner", description: "", enabled: true, handles: ["planning"], canAssign: [] },
  { id: "builder", label: "Builder", description: "", enabled: true, handles: ["implementation"], canAssign: [] },
];

const twoNodes: SavedDefinition = {
  nodes: [
    { id: "plan", type: "agent", agent: "planner", kind: "planning", title: "Plan", runs: 1, position: { x: 100, y: 50 } },
    { id: "build", type: "agent", agent: "builder", kind: "implementation", title: "Build", runs: 1, position: { x: 400, y: 50 } },
  ],
  edges: [{ id: "e1", from: "plan", to: "build", kind: "required" }],
};

const oneNode: SavedDefinition = { nodes: [twoNodes.nodes[0]], edges: [] };

function step(nodeId: string, agent: string, status: StepView["status"], itemId: string | null): StepView {
  return { nodeId, itemId, status, runs: 0, lastRunId: null, agent, kind: "k", taskUrl: itemId === null ? null : `/tasks/${itemId}`, runUrl: null, agentUrl: "" };
}

function run(runId: number, nodeId: string): RunView {
  return { runId, agent: "a", taskId: "t", taskTitle: "t", nodeId, outcome: "success", error: null, startedAt: "", endedAt: null, resultStatus: null, resultBody: null, resultItemsBody: null, outputs: [], estimate: null, seconds: 1, taskUrl: "", runUrl: "" };
}

function view(id: string, flowId: string, definition: SavedDefinition, status: ExecutionView["status"], steps: StepView[] = [], runs: RunView[] = []): ExecutionView {
  return { id, flowId, flowName: flowId, flowVersion: 1, status, error: null, startedAt: "", finishedAt: null, target: { kind: "task", label: "", url: "", external: false }, definition, steps, runs, progress: { done: 0, total: 0 } };
}

function list(flowId: string, executionId: string): FlowExecutionList {
  return { flowId, flowName: flowId, executions: [{ id: executionId, status: "done", startedAt: "2026-11-08T10:00:00.000Z" }] };
}

function groups(nodes: ReturnType<typeof executionCanvasOf>["nodes"]): PipelineNode[] {
  return nodes.filter(isPipeline);
}

function cards(nodes: ReturnType<typeof executionCanvasOf>["nodes"]): ExecutionCardNode[] {
  return nodes.filter((node): node is ExecutionCardNode => !isPipeline(node));
}

describe("executionCanvasOf frames", () => {
  it("stacks the frames in the order given, the first (the latest start) at the top", () => {
    const { nodes } = executionCanvasOf([
      { list: list("F-new", "FX-9"), view: view("FX-9", "F-new", twoNodes, "running") },
      { list: list("F-old", "FX-2"), view: view("FX-2", "F-old", oneNode, "done") },
    ], agents);
    const [first, second] = groups(nodes);

    assert.deepEqual([first.id, second.id], ["F-new", "F-old"]);
    assert.deepEqual(first.position, { x: 0, y: HEADER_HEIGHT });
    assert.equal(second.position.y, first.position.y + (first.height ?? 0) + PIPELINE_GAP + HEADER_HEIGHT);
  });

  it("draws each frame from its execution's own definition, so an older run draws as it ran", () => {
    const { nodes, edges } = executionCanvasOf([{ list: list("F-1", "FX-1"), view: view("FX-1", "F-1", oneNode, "done") }], agents);

    assert.deepEqual(cards(nodes).map((card) => card.id), ["F-1/plan"]);
    assert.deepEqual(edges, []);
  });

  it("keeps the editor's edges, read-only frames and the progress line's room above the cards", () => {
    const { nodes, edges } = executionCanvasOf([{ list: list("F-1", "FX-1"), view: view("FX-1", "F-1", twoNodes, "done") }], agents);
    const [group] = groups(nodes);
    const [plan] = cards(nodes);

    assert.deepEqual(edges.map((edge) => [edge.id, edge.source, edge.target, edge.type, edge.data?.kind]), [["F-1/e1", "F-1/plan", "F-1/build", "flow", "required"]]);
    assert.equal(group.draggable, false);
    assert.deepEqual(plan.position, { x: FIRST_NODE_SPOT.x, y: FIRST_NODE_SPOT.y + STATION_ROOM });
    assert.equal(group.height, frameSize(cards(nodes)).height);
  });

  it("widens a frame for its progress line when its cards would leave it narrow", () => {
    const stacked: SavedDefinition = { nodes: [0, 1, 2, 3].map((index) => ({ ...twoNodes.nodes[0], id: `n${index}`, position: { x: 0, y: index * 80 } })), edges: [] };
    const { nodes } = executionCanvasOf([{ list: list("F-1", "FX-1"), view: view("FX-1", "F-1", stacked, "done") }], agents);
    const [group] = groups(nodes);

    assert.ok((group.width ?? 0) > frameSize(cards(nodes)).width);
  });
});

describe("executionCanvasOf cards", () => {
  it("tints each card by its step, counts its runs and links its task", () => {
    const steps = [step("plan", "planner", "done", "XT-1"), step("build", "builder", "in-progress", null)];
    const { nodes } = executionCanvasOf([{ list: list("F-1", "FX-1"), view: view("FX-1", "F-1", twoNodes, "running", steps, [run(1, "plan"), run(2, "plan")]) }], agents);

    assert.deepEqual(cards(nodes).map((card) => [card.data.agentLabel, card.data.tone, card.data.runCount, card.data.taskUrl]), [["Planner", "done", 2, "/tasks/XT-1"], ["Builder", "running", 0, null]]);
  });
});

describe("cardTone", () => {
  it("is pending for a node without a step yet and the step's tone otherwise", () => {
    assert.equal(cardTone(undefined, "running"), "pending");
    assert.equal(cardTone("skipped", "done"), "skipped");
    assert.equal(cardTone("final", "done"), "done");
  });

  it("is failed for a cancelled step of an execution that was not cancelled, cancelled when it was", () => {
    assert.equal(cardTone("cancelled", "failed"), "failed");
    assert.equal(cardTone("cancelled", "cancelled"), "cancelled");
  });
});
