import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { FlowEdge, SavedDefinition } from "@/models/FlowDefinition";
import { NO_SETTINGS } from "./flowSettings";
import { edgeAriaLabel, isEdgeToggleKey, isPlainClick, toggledKind, withEdgeKindToggled, withEdgeLabels } from "./edgeKind";
import { workspaceLoops } from "./loopChips";
import { withLoopMaxKept } from "./loopMaxKept";
import { flattenPipelines, isDirty, openPipelines, pipelineDefinition, revertPipeline, snapshotOf } from "./workspace";

const agents = new Map([
  ["planner", { label: "Planner", handles: ["planning"] }],
  ["builder", { label: "Builder", handles: ["implementation"] }],
]);

// Two agents calling each other: develop → review (required), review → develop (optional, the loop's closing call, 4 passes).
const stored: SavedDefinition = {
  nodes: [
    { id: "develop", type: "agent", agent: "planner", kind: "planning", title: "Develop", runs: 1, position: { x: 100, y: 100 } },
    { id: "review", type: "agent", agent: "builder", kind: "implementation", title: "Review", runs: 1, position: { x: 500, y: 100 } },
  ],
  edges: [
    { id: "e1", from: "develop", to: "review", kind: "required" },
    { id: "e2", from: "review", to: "develop", kind: "optional" },
  ],
  loops: [{ closingEdge: "e2", max: 4 }],
};

const CLOSING = "FL-1/e2";

function opened() {
  const [pipeline] = openPipelines([{ id: "FL-1", name: "Flow", definition: stored, position: { x: 0, y: 0 } }], agents);

  return { pipeline, ...flattenPipelines([pipeline]) };
}

const kindOf = (edges: readonly FlowEdge[], id: string) => edges.find((edge) => edge.id === id)?.data?.kind;

describe("toggledKind", () => {
  it("turns required into optional and optional into required", () => {
    assert.equal(toggledKind("required"), "optional");
    assert.equal(toggledKind("optional"), "required");
  });
});

describe("withEdgeKindToggled", () => {
  it("switches only the named call, keeps its loop maximum and leaves the others as they were", () => {
    const { edges } = opened();
    const toggled = withEdgeKindToggled(edges, CLOSING);

    assert.equal(kindOf(toggled, CLOSING), "required");
    assert.equal(toggled.find((edge) => edge.id === CLOSING)?.data?.loopMax, 4);
    assert.equal(toggled.find((edge) => edge.id === "FL-1/e1"), edges.find((edge) => edge.id === "FL-1/e1"));
    assert.equal(kindOf(edges, CLOSING), "optional");
  });

  it("switches back on the second toggle", () => {
    const { edges } = opened();

    assert.equal(kindOf(withEdgeKindToggled(withEdgeKindToggled(edges, CLOSING), CLOSING), CLOSING), "optional");
  });
});

describe("a pipeline after a call's kind is toggled", () => {
  it("is dirty, is clean again when toggled back, and a revert brings the saved kind back", () => {
    const { pipeline, nodes, edges } = opened();
    const saved = snapshotOf("Flow", pipelineDefinition("FL-1", nodes, edges, pipeline.frame), NO_SETTINGS);
    const toggled = withEdgeKindToggled(edges, "FL-1/e1");
    const dirtyOf = (changed: readonly FlowEdge[]) => isDirty(saved, "Flow", pipelineDefinition("FL-1", nodes, [...changed], pipeline.frame), NO_SETTINGS);

    assert.equal(dirtyOf(edges), false);
    assert.equal(dirtyOf(toggled), true);
    assert.equal(dirtyOf(withEdgeKindToggled(toggled, "FL-1/e1")), false);

    const reverted = revertPipeline(nodes, toggled, "FL-1", saved, pipeline.frame, agents);

    assert.equal(kindOf(reverted.edges, "FL-1/e1"), "required");
    assert.equal(dirtyOf(reverted.edges), false);
  });

  it("saves the kind it was toggled to", () => {
    const { pipeline, nodes, edges } = opened();
    const definition = pipelineDefinition("FL-1", nodes, withEdgeKindToggled(edges, "FL-1/e1"), pipeline.frame);

    assert.equal(definition.edges.find((edge) => edge.id === "e1")?.kind, "optional");
  });
});

describe("the loop chip when the closing call is toggled", () => {
  it("disappears when the closing call becomes required and comes back, with its maximum, when it is optional again", () => {
    const remembered = new Map<string, number>();
    const { nodes, edges } = opened();
    const none = new Set<string>();
    const loopsOf = (current: readonly FlowEdge[]) => workspaceLoops(nodes, current, none);
    const editableOf = (current: readonly FlowEdge[]) => loopsOf(current).chips.filter((chip) => chip.note === null);
    const settle = (current: readonly FlowEdge[]) => withLoopMaxKept(current, loopsOf(current).closingEdgeIds, remembered);

    assert.deepEqual(editableOf(edges).map((chip) => chip.max), [4]);
    settle(edges);

    const required = settle(withEdgeKindToggled(edges, CLOSING));

    assert.deepEqual(editableOf(required), []);
    assert.equal("loopMax" in (required.find((edge) => edge.id === CLOSING)?.data ?? {}), false);

    const optional = settle(withEdgeKindToggled(required, CLOSING));

    assert.deepEqual(editableOf(optional).map((chip) => chip.max), [4]);
    assert.equal(optional.find((edge) => edge.id === CLOSING)?.data?.loopMax, 4);
  });

  it("appears with the default maximum when a call drawn as required is toggled to optional and closes the loop", () => {
    const { nodes, edges } = flattenPipelines(openPipelines([{ id: "FL-1", name: "Flow", definition: { ...stored, loops: undefined, edges: [stored.edges[0], { ...stored.edges[1], kind: "required" }] }, position: { x: 0, y: 0 } }], agents));
    const none = new Set<string>();

    assert.deepEqual(workspaceLoops(nodes, edges, none).chips.map((chip) => chip.note === null), [false]);
    assert.deepEqual(workspaceLoops(nodes, withEdgeKindToggled(edges, CLOSING), none).chips.map((chip) => [chip.note, chip.max]), [[null, 3]]);
  });

  it("turns read-only when the call into the loop is toggled to optional, which the loop rules refuse", () => {
    const { nodes, edges } = opened();
    const { chips } = workspaceLoops(nodes, withEdgeKindToggled(edges, "FL-1/e1"), new Set());

    assert.deepEqual(chips.map((chip) => chip.note === null), [false]);
  });
});

describe("a call's accessible name", () => {
  it("says its kind, its two cards and what a click does", () => {
    assert.equal(edgeAriaLabel("required", "Planner", "Builder"), "Required call from Planner to Builder, click to make optional");
    assert.equal(edgeAriaLabel("optional", "Builder", "Planner"), "Optional call from Builder to Planner, click to make required");
  });

  it("is set on every call of the canvas from its cards' agent names, and follows a toggle", () => {
    const { nodes, edges } = opened();
    const labelled = withEdgeLabels(edges, nodes);

    assert.equal(labelled.find((edge) => edge.id === "FL-1/e1")?.ariaLabel, "Required call from Planner to Builder, click to make optional");
    assert.equal(withEdgeLabels(withEdgeKindToggled(labelled, CLOSING), nodes).find((edge) => edge.id === CLOSING)?.ariaLabel, "Required call from Builder to Planner, click to make optional");
  });

  it("returns the same edges when every label is already right", () => {
    const { nodes, edges } = opened();
    const labelled = withEdgeLabels(edges, nodes);

    assert.equal(withEdgeLabels(labelled, nodes), labelled);
  });
});

describe("isPlainClick", () => {
  it("is a click with no Shift, Ctrl or Cmd held, which add to a selection instead", () => {
    const click = { shiftKey: false, ctrlKey: false, metaKey: false };

    assert.equal(isPlainClick(click), true);
    assert.deepEqual([{ ...click, shiftKey: true }, { ...click, ctrlKey: true }, { ...click, metaKey: true }].map(isPlainClick), [false, false, false]);
  });
});

describe("isEdgeToggleKey", () => {
  it("is Enter and Space, and no other key", () => {
    assert.deepEqual(["Enter", " ", "Escape", "Delete", "a"].map(isEdgeToggleKey), [true, true, false, false, false]);
  });
});
