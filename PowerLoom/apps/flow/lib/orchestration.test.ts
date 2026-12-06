import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { flowDefinitionSchema } from "@powerloom/core/src/models/FlowDefinition";
import type { FlowAgent } from "@/models/FlowAgent";
import type { SavedDefinition } from "@/models/FlowDefinition";
import { withEdgeKindToggled, withEdgeLabels } from "./edgeKind";
import { NO_SETTINGS } from "./flowSettings";
import { workspaceLoops } from "./loopChips";
import { derivedKindOf, edgeRole, nodesById, withDerivedKinds, withEntry, withKind } from "./orchestration";
import {
  agentNode,
  childrenOf,
  connectEdge,
  FIRST_NODE_SPOT,
  flattenPipelines,
  isDirty,
  isOrchestratedEntry,
  newPipeline,
  openPipelines,
  pipelineDefinition,
  renamePipeline,
  revertPipeline,
  snapshotOf,
} from "./workspace";

const agents = new Map([
  ["coordinator", { label: "Coordinator", handles: ["coordination"] }],
  ["builder", { label: "Builder", handles: ["implementation"] }],
]);

// The entry calls two workers (one edge saved with the call settings of an earlier version, one without); the workers call each other
// in a circle, which grants nothing.
const orchestrated: SavedDefinition = {
  kind: "orchestrated",
  nodes: [
    { id: "lead", type: "agent", agent: "coordinator", kind: "coordination", title: "Lead", runs: 1, position: { x: 40, y: 80 }, entry: true },
    { id: "first", type: "agent", agent: "builder", kind: "implementation", title: "First", runs: 1, position: { x: 320, y: 40 } },
    { id: "second", type: "agent", agent: "builder", kind: "implementation", title: "Second", runs: 1, position: { x: 320, y: 160 }, entry: false },
  ],
  edges: [
    { id: "e1", from: "lead", to: "first", kind: "required", maxCalls: 2, mode: "task" },
    { id: "e2", from: "lead", to: "second", kind: "optional" },
    { id: "e3", from: "first", to: "second", kind: "optional" },
    { id: "e4", from: "second", to: "first", kind: "optional" },
  ],
};

const fixed: SavedDefinition = { nodes: orchestrated.nodes.slice(0, 2).map(({ entry: _unmarked, ...node }) => node), edges: [{ id: "e1", from: "lead", to: "first", kind: "required" }] };

function workspaceOf(definition: SavedDefinition) {
  const opened = openPipelines([{ id: "FL-1", name: "F", definition, position: null }], agents);
  const { nodes, edges } = flattenPipelines(opened);
  const frame = opened[0].frame;

  return { nodes, edges, frame, definition: pipelineDefinition("FL-1", nodes, edges, frame) };
}

describe("an orchestrated flow on the canvas", () => {
  it("is saved as it was loaded: its kind, its entry and the call settings a connection was saved with, and no loops", () => {
    const { definition } = workspaceOf(orchestrated);

    assert.deepEqual(definition, orchestrated);
    assert.deepEqual(flowDefinitionSchema.parse(definition), orchestrated);
  });

  it("keeps them through a discard of changes", () => {
    const { nodes, edges, frame, definition } = workspaceOf(orchestrated);
    const changed = withKind(withEntry(nodes, "FL-1", "FL-1/first"), "FL-1", "fixed");
    const reverted = revertPipeline(changed, edges.slice(1), "FL-1", snapshotOf("F", definition, NO_SETTINGS), frame, agents);

    assert.deepEqual(pipelineDefinition("FL-1", reverted.nodes, reverted.edges, reverted.frame), definition);
  });

  it("keeps them when a draft takes its saved flow's id", () => {
    const { nodes, edges, frame } = workspaceOf(orchestrated);
    const renamed = renamePipeline(nodes, edges, "FL-1", "FL-2");

    assert.deepEqual(pipelineDefinition("FL-2", renamed.nodes, renamed.edges, frame), orchestrated);
  });

  it("keeps no maximum for a loop its workers form, and says on the closing call that the Coordinator decides", () => {
    // One way into the circle and an optional call back: what a fixed flow draws a loop chip for.
    const circled = orchestrated.edges.filter((edge) => edge.id !== "e2").map((edge) => (edge.id === "e3" ? { ...edge, kind: "required" as const } : edge));
    const { nodes, edges } = workspaceOf({ ...orchestrated, edges: circled });
    const loops = workspaceLoops(nodes, edges, new Set());

    assert.deepEqual(loops.chips.map((chip) => [chip.edgeId, chip.note?.text]), [["FL-1/e4", "Coordinator decides"]]);
    assert.equal(loops.closingEdgeIds.size, 0);
    assert.equal(workspaceLoops(withKind(nodes, "FL-1", "fixed"), edges, new Set()).chips.length, 1);
  });
});

describe("a pipeline's kind", () => {
  it("leaves a fixed flow saved without one as it is", () => {
    const { nodes, definition } = workspaceOf(fixed);

    assert.equal("kind" in definition, false);
    assert.deepEqual(withKind(nodes, "FL-1", "fixed"), nodes);
  });

  it("keeps a saved fixed word when Fixed is chosen again", () => {
    const { nodes, edges, frame } = workspaceOf({ ...fixed, kind: "fixed" });

    assert.equal(pipelineDefinition("FL-1", withKind(nodes, "FL-1", "fixed"), edges, frame).kind, "fixed");
  });

  it("makes the flow unsaved when switched, and saved again when switched back", () => {
    const { nodes, edges, frame, definition } = workspaceOf(fixed);
    const saved = snapshotOf("F", definition, NO_SETTINGS);
    const switched = withKind(nodes, "FL-1", "orchestrated");
    const dirtyOf = (changed: typeof nodes) => isDirty(saved, "F", pipelineDefinition("FL-1", changed, edges, frame), NO_SETTINGS);

    assert.equal(pipelineDefinition("FL-1", switched, edges, frame).kind, "orchestrated");
    assert.equal(dirtyOf(switched), true);
    assert.equal(dirtyOf(withKind(switched, "FL-1", "fixed")), false);
  });
});

describe("an orchestrated flow's entry", () => {
  it("moves to the card that is marked, so exactly one carries it", () => {
    const { nodes, edges, frame } = workspaceOf(orchestrated);
    const definition = pipelineDefinition("FL-1", withEntry(nodes, "FL-1", "FL-1/first"), edges, frame);

    assert.deepEqual(definition.nodes.map((node) => node.entry), [undefined, true, undefined]);
  });

  it("is refused by the save until a card is marked", () => {
    const { nodes, edges, frame } = workspaceOf(fixed);
    const unmarked = withKind(nodes, "FL-1", "orchestrated");

    assert.equal(flowDefinitionSchema.safeParse(pipelineDefinition("FL-1", unmarked, edges, frame)).success, false);
    assert.equal(flowDefinitionSchema.safeParse(pipelineDefinition("FL-1", withEntry(unmarked, "FL-1", "FL-1/lead"), edges, frame)).success, true);
  });

  it("takes no connection into it, while a fixed flow's marked card does", () => {
    const { nodes } = workspaceOf(orchestrated);
    const back = { source: "FL-1/first", target: "FL-1/lead", sourceHandle: null, targetHandle: null };

    assert.equal(isOrchestratedEntry(nodes, "FL-1/lead"), true);
    assert.equal(isOrchestratedEntry(nodes, "FL-1/first"), false);
    assert.equal(connectEdge("FL-1", back, nodes, []), null);
    assert.notEqual(connectEdge("FL-1", back, withKind(nodes, "FL-1", "fixed"), []), null);
  });
});

describe("an orchestrated flow's connections", () => {
  it("are calls out of the entry and mean nothing elsewhere; a fixed flow's are its order", () => {
    const { nodes } = workspaceOf(orchestrated);
    const lookup = nodesById(nodes);

    assert.equal(edgeRole("FL-1/lead", lookup), "call");
    assert.equal(edgeRole("FL-1/first", lookup), "idle");
    assert.equal(edgeRole("FL-1/lead", nodesById(withKind(nodes, "FL-1", "fixed"))), "order");
  });

  it("have no required or optional to switch", () => {
    const { nodes, edges } = workspaceOf(orchestrated);

    assert.deepEqual(withEdgeKindToggled(edges, "FL-1/e1", nodes), edges);
    assert.equal(withEdgeKindToggled(edges, "FL-1/e1", withKind(nodes, "FL-1", "fixed"))[0].data?.kind, "optional");
  });

  it("are named to a screen reader as calls, or as having no effect", () => {
    const { nodes, edges } = workspaceOf(orchestrated);
    const labels = withEdgeLabels(edges, nodes).map((edge) => edge.ariaLabel);

    assert.equal(labels[0], "Call from Coordinator to Builder, select to set its limits");
    assert.equal(labels[2], "Connection from Builder to Builder with no effect: only the entry's connections are calls");
  });
});

describe("an agent with its own task type", () => {
  const coordinator: FlowAgent = { id: "coordinator", label: "Coordinator", description: "", enabled: true, handles: ["coordination"], canAssign: [] };

  it("is added as a node of that type, which a save accepts", () => {
    const draft = newPipeline("draft-1", { x: 0, y: 0 });
    const nodes = [draft.group, agentNode("draft-1", coordinator, FIRST_NODE_SPOT)];
    const marked = withEntry(withKind(nodes, "draft-1", "orchestrated"), "draft-1", childrenOf(nodes, "draft-1")[0].id);
    const definition = pipelineDefinition("draft-1", marked, [], draft.frame);

    assert.equal(definition.nodes[0].kind, "coordination");
    assert.equal(flowDefinitionSchema.safeParse(definition).success, true);
  });
});

describe("a flow's kind from its cards", () => {
  const coordinators = new Set(["coordinator"]);

  it("is orchestrated with a Coordinator card, which is its entry", () => {
    const { nodes } = workspaceOf(orchestrated);

    assert.deepEqual(derivedKindOf(childrenOf(nodes, "FL-1"), coordinators), { kind: "orchestrated", entryId: "FL-1/lead" });
  });

  it("is fixed without one, and has no entry", () => {
    const { nodes } = workspaceOf(orchestrated);

    assert.deepEqual(derivedKindOf(childrenOf(nodes, "FL-1"), new Set()), { kind: "fixed", entryId: null });
  });

  it("leaves a flow that already says it alone, as the same nodes", () => {
    const { nodes } = workspaceOf(orchestrated);

    assert.equal(withDerivedKinds(nodes, coordinators), nodes);
  });

  it("turns a flow fixed and drops its entry once its Coordinator card is gone", () => {
    const { nodes, edges, frame } = workspaceOf(orchestrated);
    const derived = withDerivedKinds(nodes, new Set());
    const definition = pipelineDefinition("FL-1", derived, edges, frame);

    assert.equal(definition.kind, undefined, "a fixed flow is saved without a kind");
    assert.equal(definition.nodes.some((node) => node.entry === true), false);
  });

  it("marks the Coordinator card the entry of a flow that held another", () => {
    const { nodes } = workspaceOf(orchestrated);
    const derived = withDerivedKinds(withEntry(nodes, "FL-1", "FL-1/first"), coordinators);

    assert.deepEqual(childrenOf(derived, "FL-1").filter((card) => card.data.entry === true).map((card) => card.id), ["FL-1/lead"]);
  });
});
