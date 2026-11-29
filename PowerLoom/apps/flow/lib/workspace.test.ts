import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SavedDefinition } from "@/models/FlowDefinition";
import type { FlowSettings } from "@/models/FlowSettings";
import type { PipelineFrame } from "@/models/PipelineFrame";
import type { PipelineNode } from "@/models/PipelineNode";
import { NO_SETTINGS } from "./flowSettings";
import {
  canvasId,
  childrenOf,
  connectEdge,
  FIRST_NODE_SPOT,
  FRAME_PADDING,
  flattenPipelines,
  flowPositionOf,
  frameAfterSave,
  frameOrigin,
  frameSize,
  HEADER_HEIGHT,
  isDirty,
  localPosition,
  matchingPipelines,
  newPipeline,
  openPipelines,
  pipelineAt,
  pipelineDefinition,
  PIPELINE_GAP,
  placePipelines,
  pointBelowCanvas,
  renamePipeline,
  revertPipeline,
  snapshotOf,
  targetPipeline,
  withFrames,
  withoutPipeline,
} from "./workspace";

const agents = new Map([
  ["planner", { label: "Planner", handles: ["planning"] }],
  ["builder", { label: "Builder", handles: ["implementation"] }],
]);

const saved: SavedDefinition = {
  nodes: [
    { id: "intake", type: "agent", agent: "planner", kind: "planning", title: "{kind} for {flow}", runs: 1, position: { x: 40, y: 160.4000244140625 } },
    { id: "plan", type: "agent", agent: "planner", kind: "planning", title: "{kind} for {flow}", runs: 1, position: { x: 320.1, y: 80 } },
    { id: "build-lk3j-ab12c", type: "agent", agent: "builder", kind: "implementation", title: "Build it", runs: 3, position: { x: 600, y: 80.30000000000001 } },
  ],
  edges: [
    { id: "xy-edge__intakeplan", from: "intake", to: "plan", kind: "required" },
    { id: "e2", from: "plan", to: "build-lk3j-ab12c", kind: "optional" },
  ],
};

const negative: SavedDefinition = {
  nodes: [
    { id: "intake", type: "agent", agent: "planner", kind: "planning", title: "{kind} for {flow}", runs: 1, position: { x: -120.7, y: -30.3 } },
    { id: "plan", type: "agent", agent: "planner", kind: "planning", title: "{kind} for {flow}", runs: 1, position: { x: 0.1, y: 5.3 } },
    { id: "build", type: "agent", agent: "builder", kind: "implementation", title: "Build it", runs: 1, position: { x: 200.123456789, y: -4.4 } },
  ],
  edges: [{ id: "e1", from: "intake", to: "plan", kind: "required" }],
};

const none = new Set<string>();

interface TestFlow {
  id: string;
  position: { x: number; y: number } | null;
  definition?: SavedDefinition;
}

function workspaceOf(...flows: TestFlow[]) {
  const opened = openPipelines(flows.map((flow) => ({ id: flow.id, name: flow.id, definition: flow.definition ?? saved, position: flow.position })), agents);
  const frames = new Map<string, PipelineFrame>(opened.map((pipeline) => [pipeline.group.id, pipeline.frame]));
  const { nodes, edges } = flattenPipelines(opened);

  return { nodes, edges, frames, definitionOf: (id: string, changedNodes = nodes, changedEdges = edges) => pipelineDefinition(id, changedNodes, changedEdges, frames.get(id)!) };
}

describe("a pipeline's approval mode", () => {
  it("is not in the definition a save sends, even for a flow saved with one: each run chooses its own", () => {
    const { nodes, edges, frames } = workspaceOf({ id: "FL-001", position: null, definition: { ...saved, approval: "auto" } });
    const sent = pipelineDefinition("FL-001", nodes, edges, frames.get("FL-001")!);

    assert.equal("approval" in sent, false);
    assert.equal(isDirty(snapshotOf("F", sent, NO_SETTINGS), "F", pipelineDefinition("FL-001", nodes, edges, frames.get("FL-001")!), NO_SETTINGS), false);
  });
});

describe("the workspace's id mapping", () => {
  it("gives every canvas id the flow's prefix and the group the bare flow id", () => {
    const { nodes, edges } = workspaceOf({ id: "FL-001", position: null });

    assert.deepEqual(nodes.map((node) => node.id), ["FL-001", "FL-001/intake", "FL-001/plan", "FL-001/build-lk3j-ab12c"]);
    assert.deepEqual(nodes.slice(1).map((node) => node.parentId), ["FL-001", "FL-001", "FL-001"]);
    assert.deepEqual(nodes.slice(1).map((node) => node.extent), ["parent", "parent", "parent"]);
    assert.deepEqual(edges.map((edge) => [edge.id, edge.source, edge.target]), [["FL-001/xy-edge__intakeplan", "FL-001/intake", "FL-001/plan"], ["FL-001/e2", "FL-001/plan", "FL-001/build-lk3j-ab12c"]]);
  });

  it("saves a definition byte-equal to the one opened, positions included, and without the prefix", () => {
    const { definitionOf } = workspaceOf({ id: "FL-001", position: { x: 5, y: 9 } }, { id: "FL-002", position: null });

    assert.equal(JSON.stringify(definitionOf("FL-001")), JSON.stringify(saved));
    assert.equal(JSON.stringify(definitionOf("FL-002")), JSON.stringify(saved));
  });

  it("keeps two flows with the same node ids apart", () => {
    const { nodes, definitionOf } = workspaceOf({ id: "FL-001", position: null }, { id: "FL-002", position: null });

    assert.equal(new Set(nodes.map((node) => node.id)).size, nodes.length);
    assert.equal(childrenOf(nodes, "FL-001").length, 3);
    assert.equal(definitionOf("FL-002").edges.length, 2);
  });

  it("is not fooled by a flow id that starts with another's", () => {
    const { definitionOf } = workspaceOf({ id: "FL-1", position: null }, { id: "FL-10", position: null });

    assert.equal(definitionOf("FL-1").nodes.length, 3);
    assert.equal(definitionOf("FL-10").edges.length, 2);
  });

  it("renames a saved draft's group, nodes and edges to the flow's id", () => {
    const draft = workspaceOf({ id: "draft-1", position: null });
    const renamed = renamePipeline(draft.nodes, draft.edges, "draft-1", "FL-007");

    assert.deepEqual(renamed.nodes.map((node) => [node.id, node.parentId]), [["FL-007", undefined], ["FL-007/intake", "FL-007"], ["FL-007/plan", "FL-007"], ["FL-007/build-lk3j-ab12c", "FL-007"]]);
    assert.deepEqual(renamed.edges.map((edge) => [edge.id, edge.source, edge.target]), [["FL-007/xy-edge__intakeplan", "FL-007/intake", "FL-007/plan"], ["FL-007/e2", "FL-007/plan", "FL-007/build-lk3j-ab12c"]]);
    assert.equal(childrenOf(renamed.nodes, "FL-007").length, 3);
  });

  it("starts a new pipeline as an empty frame the palette can drop into, with no trigger node", () => {
    const draft = flattenPipelines([newPipeline("draft-1", { x: 0, y: 100 })]);
    const frame = newPipeline("draft-1", { x: 0, y: 100 }).frame;

    assert.deepEqual(draft.nodes.map((node) => node.id), ["draft-1"]);
    assert.deepEqual(pipelineDefinition("draft-1", draft.nodes, draft.edges, frame).nodes, []);
    assert.equal(pipelineAt(draft.nodes, { x: 100, y: 150 }, none), "draft-1");
  });

  it("lets a drag that starts anywhere on the frame move the pipeline, as the grab cursor says", () => {
    const [group] = flattenPipelines([newPipeline("draft-1", { x: 0, y: 100 })]).nodes;

    assert.equal(group.draggable, true);
    assert.equal(group.dragHandle, undefined);
  });

  it("removes a pipeline with its nodes and edges and nothing else", () => {
    const { nodes, edges } = workspaceOf({ id: "FL-001", position: null }, { id: "FL-002", position: null });
    const rest = withoutPipeline(nodes, edges, "FL-001");

    assert.deepEqual(rest.nodes.map((node) => node.id).filter((id) => id.startsWith("FL-001")), []);
    assert.equal(rest.nodes.length, 4);
    assert.equal(rest.edges.length, 2);
  });
});

describe("a flow with negative coordinates", () => {
  it("gets a frame whose origin is the smallest position minus the padding, and every node inside it", () => {
    const { nodes } = workspaceOf({ id: "FL-001", position: { x: 0, y: 0 }, definition: negative });
    const local = childrenOf(nodes, "FL-001").map((child) => child.position);

    assert.deepEqual(frameOrigin(negative.nodes), { x: -120.7 - FRAME_PADDING, y: -30.3 - FRAME_PADDING });
    assert.ok(local.every((point) => point.x >= FRAME_PADDING - 0.001 && point.y >= FRAME_PADDING - 0.001));
  });

  it("saves the same definition byte for byte when nothing moved", () => {
    const { definitionOf } = workspaceOf({ id: "FL-001", position: { x: 300, y: 200 }, definition: negative });

    assert.equal(JSON.stringify(definitionOf("FL-001")), JSON.stringify(negative));
  });

  it("keeps the untouched nodes exact and writes a moved one in definition coordinates", () => {
    const { nodes, definitionOf } = workspaceOf({ id: "FL-001", position: null, definition: negative });
    const moved = nodes.map((node) => (node.id === "FL-001/plan" ? { ...node, position: { x: node.position.x + 100, y: node.position.y + 10 } } : node));
    const [intake, plan, build] = definitionOf("FL-001", moved).nodes;

    assert.deepEqual(intake.position, { x: -120.7, y: -30.3 });
    assert.deepEqual(build.position, { x: 200.123456789, y: -4.4 });
    assert.ok(Math.abs(plan.position.x - 100.1) < 1e-9 && Math.abs(plan.position.y - 15.3) < 1e-9);
  });

  it("draws every node where the flow's position puts the definition's (0, 0)", () => {
    const { nodes, frames } = workspaceOf({ id: "FL-001", position: { x: 300, y: 200 }, definition: negative });
    const group = nodes[0] as PipelineNode;
    const intake = childrenOf(nodes, "FL-001")[0];

    assert.ok(Math.abs(group.position.x + intake.position.x - (300 - 120.7)) < 1e-9);
    assert.ok(Math.abs(group.position.y + intake.position.y - (200 - 30.3)) < 1e-9);
    assert.deepEqual(flowPositionOf(group.position, frames.get("FL-001")!), { x: 300, y: 200 });
  });

  it("is clean when opened and after a save, which pairs each node with the position that was sent", () => {
    const { nodes, edges, frames } = workspaceOf({ id: "FL-001", position: null, definition: negative });
    const moved = nodes.map((node) => (node.id === "FL-001/build" ? { ...node, position: { x: 300, y: 90 } } : node));
    const sent = pipelineDefinition("FL-001", moved, edges, frames.get("FL-001")!);
    const after = frameAfterSave(frames.get("FL-001")!, "FL-001", moved, sent);

    assert.equal(isDirty(snapshotOf("F", sent, NO_SETTINGS), "F", pipelineDefinition("FL-001", moved, edges, after), NO_SETTINGS), false);
    assert.equal(JSON.stringify(pipelineDefinition("FL-001", moved, edges, after)), JSON.stringify(sent));
  });
});

describe("a pipeline's dirty state", () => {
  it("is clean when opened, dirty after a change and clean again when the change is undone", () => {
    const { nodes, definitionOf } = workspaceOf({ id: "FL-001", position: null });
    const baseline = snapshotOf("Refine", definitionOf("FL-001"), NO_SETTINGS);
    const moved = nodes.map((node) => (node.id === "FL-001/plan" ? { ...node, position: { x: 1, y: 2 } } : node));

    assert.equal(isDirty(baseline, "Refine", definitionOf("FL-001"), NO_SETTINGS), false);
    assert.equal(isDirty(baseline, "Refine", definitionOf("FL-001", moved), NO_SETTINGS), true);
    assert.equal(isDirty(baseline, "Refine", definitionOf("FL-001"), NO_SETTINGS), false);
  });

  it("follows a rename, and a pipeline never saved is always dirty", () => {
    const { definitionOf } = workspaceOf({ id: "FL-001", position: null });
    const definition = definitionOf("FL-001");

    assert.equal(isDirty(snapshotOf("Refine", definition, NO_SETTINGS), "  Refine ", definition, NO_SETTINGS), false);
    assert.equal(isDirty(snapshotOf("Refine", definition, NO_SETTINGS), "Refine 2", definition, NO_SETTINGS), true);
    assert.equal(isDirty(null, "Refine", definition, NO_SETTINGS), true);
  });

  it("is dirty when only the trigger or the approval changed", () => {
    const { definitionOf } = workspaceOf({ id: "FL-001", position: null });
    const definition = definitionOf("FL-001");
    const settings: FlowSettings = { trigger: "ado.newBug", approval: "ask", triggerFilter: null, schedule: null };
    const snapshot = snapshotOf("Refine", definition, settings);

    assert.equal(isDirty(snapshot, "Refine", definition, settings), false);
    assert.equal(isDirty(snapshot, "Refine", definition, { ...settings, trigger: null }), true);
    assert.equal(isDirty(snapshot, "Refine", definition, { ...settings, approval: "auto" }), true);
  });

  it("is dirty when a New mail filter changed, but not for a blank text or a filter left on another trigger", () => {
    const { definitionOf } = workspaceOf({ id: "FL-001", position: null });
    const definition = definitionOf("FL-001");
    const mail: FlowSettings = { trigger: "mail.new", approval: "ask", triggerFilter: { sender: "vendor.test" }, schedule: null };
    const snapshot = snapshotOf("Refine", definition, mail);

    assert.equal(isDirty(snapshot, "Refine", definition, { ...mail, triggerFilter: { sender: " vendor.test ", subject: "" } }), false);
    assert.equal(isDirty(snapshot, "Refine", definition, { ...mail, triggerFilter: { sender: "vendor.test", subject: "invoice" }, schedule: null }), true);
    assert.equal(isDirty(snapshotOf("Refine", definition, { ...mail, trigger: "ado.newPbi" }), "Refine", definition, { ...mail, trigger: "ado.newPbi", triggerFilter: null, schedule: null }), false);
  });

  it("is dirty when the schedule changed, but not when it is only written differently", () => {
    const { definitionOf } = workspaceOf({ id: "FL-001", position: null });
    const definition = definitionOf("FL-001");
    const scheduled: FlowSettings = { trigger: "schedule", approval: "ask", triggerFilter: null, schedule: { cron: "0 9 * * 1-5", timeZone: "Europe/Kyiv" } };
    const snapshot = snapshotOf("Refine", definition, scheduled);

    assert.equal(isDirty(snapshot, "Refine", definition, { ...scheduled, schedule: { cron: " 0 9 * * 1-5", timeZone: "Europe/Kyiv" } }), false);
    assert.equal(isDirty(snapshot, "Refine", definition, { ...scheduled, schedule: { cron: "0 10 * * 1-5", timeZone: "Europe/Kyiv" } }), true);
    assert.equal(isDirty(snapshot, "Refine", definition, { ...scheduled, trigger: null, schedule: null }), true);
  });

  it("is per pipeline: a change in one leaves the other clean", () => {
    const { nodes, definitionOf } = workspaceOf({ id: "FL-001", position: null }, { id: "FL-002", position: null });
    const baselines = ["FL-001", "FL-002"].map((id) => snapshotOf(id, definitionOf(id), NO_SETTINGS));
    const changed = nodes.map((node) => (node.id === "FL-002/plan" && node.type === "agent" ? { ...node, data: { ...node.data, runs: 4 } } : node));

    assert.deepEqual(["FL-001", "FL-002"].map((id, index) => isDirty(baselines[index], id, definitionOf(id, changed), NO_SETTINGS)), [false, true]);
  });
});

describe("reverting a pipeline", () => {
  it("restores the saved nodes, edges and positions, so the pipeline is clean again", () => {
    const { nodes, edges, frames, definitionOf } = workspaceOf({ id: "FL-001", position: null });
    const snapshot = snapshotOf("Refine", definitionOf("FL-001"), NO_SETTINGS);
    const changedNodes = nodes.filter((node) => node.id !== "FL-001/build-lk3j-ab12c").map((node) => (node.id === "FL-001/plan" ? { ...node, position: { x: 1, y: 2 } } : node));
    const reverted = revertPipeline(changedNodes, edges.slice(1), "FL-001", snapshot, frames.get("FL-001")!, agents);
    const definition = pipelineDefinition("FL-001", reverted.nodes, reverted.edges, reverted.frame);

    assert.equal(JSON.stringify(definition), JSON.stringify(snapshot.definition));
    assert.equal(isDirty(snapshot, "Refine", definition, NO_SETTINGS), false);
  });

  it("leaves the other pipelines as they are", () => {
    const { nodes, edges, frames, definitionOf } = workspaceOf({ id: "FL-001", position: null }, { id: "FL-002", position: null });
    const snapshot = snapshotOf("Refine", definitionOf("FL-001"), NO_SETTINGS);
    const reverted = revertPipeline(nodes, edges, "FL-001", snapshot, frames.get("FL-001")!, agents);
    const otherOf = (all: readonly { id: string }[]) => all.filter((item) => item.id.startsWith("FL-002"));

    assert.deepEqual(otherOf(reverted.nodes), otherOf(nodes));
    assert.deepEqual(otherOf(reverted.edges), otherOf(edges));
  });

  it("keeps the frame where the flow's position puts it, whatever origin the saved nodes have", () => {
    const { nodes, edges, frames } = workspaceOf({ id: "FL-001", position: { x: 300, y: 200 }, definition: negative });
    const reverted = revertPipeline(nodes, edges, "FL-001", snapshotOf("Refine", saved, NO_SETTINGS), frames.get("FL-001")!, agents);
    const group = reverted.nodes.find((node) => node.id === "FL-001") as PipelineNode;
    const position = flowPositionOf(group.position, reverted.frame);

    assert.ok(Math.abs(position.x - 300) < 1e-9 && Math.abs(position.y - 200) < 1e-9);
  });
});

describe("connecting nodes", () => {
  const { nodes, edges, definitionOf } = workspaceOf({ id: "FL-001", position: null }, { id: "FL-002", position: null });
  const join = (source: string, target: string) => ({ source, target, sourceHandle: null, targetHandle: null });

  it("adds an optional edge inside a pipeline, with an id that carries the prefix", () => {
    const edge = connectEdge("FL-001", join("FL-001/build-lk3j-ab12c", "FL-001/plan"), nodes, edges);

    assert.ok(edge?.id.startsWith("FL-001/"));
    assert.equal(edge?.data?.kind, "optional");
    assert.equal(definitionOf("FL-001", nodes, [...edges, ...(edge ? [edge] : [])]).edges.length, 3);
  });

  it("keeps the direction it is given (drawn from either card) and drops the handles", () => {
    const forward = connectEdge("FL-001", { source: "FL-001/intake", target: "FL-001/build-lk3j-ab12c", sourceHandle: "out", targetHandle: "card" }, nodes, edges);
    const backward = connectEdge("FL-001", { source: "FL-001/build-lk3j-ab12c", target: "FL-001/intake", sourceHandle: "in", targetHandle: "out" }, nodes, edges);

    assert.deepEqual([forward?.source, forward?.target], ["FL-001/intake", "FL-001/build-lk3j-ab12c"]);
    assert.deepEqual([backward?.source, backward?.target], ["FL-001/build-lk3j-ab12c", "FL-001/intake"]);
    assert.equal(forward?.sourceHandle, undefined);
    assert.equal(backward?.targetHandle, undefined);
  });

  it("refuses an edge across pipelines, onto itself or a second one between the same two nodes", () => {
    assert.equal(connectEdge("FL-001", join("FL-001/plan", "FL-002/plan"), nodes, edges), null);
    assert.equal(connectEdge("FL-001", join("FL-001/plan", "FL-001/plan"), nodes, edges), null);
    assert.equal(connectEdge("FL-001", join("FL-001/plan", "FL-001/build-lk3j-ab12c"), nodes, edges), null);
  });
});

describe("the layout", () => {
  it("stacks a flow without a position below the lowest one, in the lowest one's column", () => {
    const placed = placePipelines([
      { id: "a", position: { x: 100, y: 50 }, height: 300 },
      { id: "b", position: { x: 700, y: 400 }, height: 300 },
      { id: "c", position: null, height: 300 },
      { id: "d", position: null, height: 400 },
    ]);

    assert.deepEqual(placed.get("a"), { x: 100, y: 50 });
    assert.deepEqual(placed.get("c"), { x: 700, y: 400 + 300 + PIPELINE_GAP + HEADER_HEIGHT });
    assert.deepEqual(placed.get("d"), { x: 700, y: 700 + PIPELINE_GAP + HEADER_HEIGHT + 300 + PIPELINE_GAP + HEADER_HEIGHT });
  });

  it("starts the first flow of an empty workspace under its header", () => {
    assert.deepEqual(placePipelines([{ id: "a", position: null, height: 300 }]).get("a"), { x: 0, y: HEADER_HEIGHT });
  });

  it("stacks the flows opened without a position, one below the other", () => {
    const { nodes } = workspaceOf({ id: "FL-001", position: null }, { id: "FL-002", position: null });
    const [first, second] = nodes.filter((node): node is PipelineNode => node.type === "pipeline");

    assert.equal(first.position.y, HEADER_HEIGHT);
    assert.equal(second.position.y, first.position.y + frameSize(childrenOf(nodes, "FL-001")).height + PIPELINE_GAP + HEADER_HEIGHT);
  });

  it("puts a new pipeline below the lowest group", () => {
    const { nodes } = workspaceOf({ id: "FL-001", position: { x: 30, y: 200 } });
    const group = nodes[0] as PipelineNode;
    const below = pointBelowCanvas(nodes);

    assert.equal(below.x, group.position.x);
    assert.ok(below.y > group.position.y + frameSize(childrenOf(nodes, "FL-001")).height);
    assert.deepEqual(pointBelowCanvas([]), { x: 0, y: HEADER_HEIGHT });
  });

  it("sizes a frame to its nodes plus room, never below the minimum", () => {
    assert.deepEqual(frameSize([]), frameSize([{ position: { x: 0, y: 0 } }]));

    const wide = frameSize([{ position: { x: 2000, y: 10 } }]);

    assert.ok(wide.width > 2000);
    assert.ok(wide.width > frameSize([]).width);
  });

  it("hugs its cards with a small padding, and keeps an empty or one-card frame big enough for its name and a drop", () => {
    const second = { x: FIRST_NODE_SPOT.x + 260, y: FIRST_NODE_SPOT.y };

    assert.deepEqual(frameSize([]), { width: 260, height: 80 });
    assert.deepEqual(frameSize([{ position: FIRST_NODE_SPOT }]), { width: 260, height: FIRST_NODE_SPOT.y + 40 + FRAME_PADDING });
    assert.deepEqual(frameSize([{ position: FIRST_NODE_SPOT }, { position: second }]), { width: second.x + 200 + FRAME_PADDING, height: FIRST_NODE_SPOT.y + 40 + FRAME_PADDING });
  });

  it("sizes each group, hides the nodes of a collapsed one and dims the search's non-matches", () => {
    const { nodes } = workspaceOf({ id: "FL-001", position: null }, { id: "FL-002", position: null });
    const drawn = withFrames(nodes, { collapsed: new Set(["FL-002"]), dimmed: new Set(["FL-001"]) });
    const group = (id: string) => drawn.find((node) => node.id === id) as PipelineNode;

    assert.equal(group("FL-001").className, "dimmed");
    assert.ok((group("FL-001").height ?? 0) > (group("FL-002").height ?? 0));
    assert.equal(group("FL-002").height, 6);
    assert.deepEqual(drawn.filter((node) => node.hidden).map((node) => node.parentId), ["FL-002", "FL-002", "FL-002"]);
    assert.equal(drawn.find((node) => node.id === "FL-001/plan")?.className, "dimmed");
  });

  it("returns a node unchanged when nothing about it changed", () => {
    const { nodes } = workspaceOf({ id: "FL-001", position: null });
    const view = { collapsed: none, dimmed: none };
    const once = withFrames(nodes, view);
    const twice = withFrames(once, view);

    assert.deepEqual(twice.map((node, index) => node === once[index]), [true, true, true, true]);
  });
});

describe("dropping an agent", () => {
  it("lands in the expanded group under the pointer, and nowhere outside every group", () => {
    const { nodes } = workspaceOf({ id: "FL-001", position: { x: 0, y: 100 } }, { id: "FL-002", position: { x: 0, y: 700 } });

    assert.equal(pipelineAt(nodes, { x: 100, y: 200 }, none), "FL-001");
    assert.equal(pipelineAt(nodes, { x: 100, y: 800 }, none), "FL-002");
    assert.equal(pipelineAt(nodes, { x: 100, y: 650 }, none), null);
    assert.equal(pipelineAt(nodes, { x: -50, y: 200 }, none), null);
    assert.equal(pipelineAt(nodes, { x: 100, y: 200 }, new Set(["FL-001"])), null);
  });

  it("takes the position relative to the group", () => {
    const { nodes } = workspaceOf({ id: "FL-001", position: { x: 300, y: 100 } });
    const group = nodes[0] as PipelineNode;

    assert.deepEqual(localPosition(group, { x: group.position.x + 50, y: group.position.y + 80 }, 3), { x: 50, y: 80 });
  });

  it("keeps a card dropped at the frame's corner FRAME_PADDING inside it, so a loop's arc and chip stay in the frame", () => {
    const group = newPipeline("draft-1", { x: 500, y: 500 }).group;

    assert.deepEqual(localPosition(group, { x: 500, y: 503 }, 0), { x: FRAME_PADDING, y: FRAME_PADDING });
  });

  it("without a pointer, starts at the first card's spot and lines the next ones up to its right", () => {
    const group = newPipeline("draft-1", { x: 500, y: 500 }).group;

    assert.deepEqual(localPosition(group, null, 0), FIRST_NODE_SPOT);
    assert.equal(localPosition(group, null, 2).y, FIRST_NODE_SPOT.y);
    assert.ok(localPosition(group, null, 1).x >= FIRST_NODE_SPOT.x + 200);
  });
});

describe("the search", () => {
  const entries = [{ id: "FL-001", name: "Refine then research" }, { id: "FL-002", name: "Nightly review" }, { id: "FL-010", name: "Release" }];

  it("matches a name or an id, ignoring case", () => {
    assert.deepEqual([...(matchingPipelines(entries, " RE") ?? [])], ["FL-001", "FL-002", "FL-010"]);
    assert.deepEqual([...(matchingPipelines(entries, "nightly") ?? [])], ["FL-002"]);
    assert.deepEqual([...(matchingPipelines(entries, "fl-010") ?? [])], ["FL-010"]);
    assert.deepEqual([...(matchingPipelines(entries, "zzz") ?? [])], []);
  });

  it("dims nothing for a blank query", () => {
    assert.equal(matchingPipelines(entries, "  "), null);
  });
});

describe("adding from the palette", () => {
  it("goes to the pipeline last worked in, else nowhere (the click starts a new pipeline)", () => {
    assert.equal(targetPipeline("FL-002", ["FL-001", "FL-002"]), "FL-002");
    assert.equal(targetPipeline("gone", ["FL-001"]), null);
    assert.equal(targetPipeline(null, ["FL-001"]), null);
    assert.equal(targetPipeline(null, ["FL-001", "FL-002"]), null);
    assert.equal(targetPipeline("FL-001", []), null);
  });
});

describe("ids", () => {
  it("builds the canvas id from the flow and the node", () => {
    assert.equal(canvasId("FL-001", "plan"), "FL-001/plan");
  });
});
