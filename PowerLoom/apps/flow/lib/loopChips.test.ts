import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SavedDefinition } from "@/models/FlowDefinition";
import { LEAST_LOOP_MAX, MOST_LOOP_MAX, dimmedChips, loopMaxOf, workspaceLoops } from "./loopChips";
import { flattenPipelines, openPipelines } from "./workspace";

const agents = new Map([
  ["planner", { label: "Planner", handles: ["planning"] }],
  ["builder", { label: "Builder", handles: ["implementation"] }],
]);

// develop → review (required); review → develop (optional): a loop of two cards, then ship after the loop.
const looping: SavedDefinition = {
  nodes: [
    { id: "develop", type: "agent", agent: "planner", kind: "planning", title: "Develop", runs: 1, position: { x: 100, y: 100 } },
    { id: "review", type: "agent", agent: "builder", kind: "implementation", title: "Review", runs: 1, position: { x: 500, y: 100 } },
    { id: "ship", type: "agent", agent: "builder", kind: "implementation", title: "Ship", runs: 1, position: { x: 900, y: 100 } },
  ],
  edges: [
    { id: "e1", from: "develop", to: "review", kind: "required" },
    { id: "e2", from: "review", to: "develop", kind: "optional" },
    { id: "e3", from: "review", to: "ship", kind: "optional" },
  ],
  loops: [{ closingEdge: "e2", max: 4 }],
};

function canvasOf(definition: SavedDefinition) {
  const opened = openPipelines([{ id: "FL-1", name: "Flow", definition, position: { x: 0, y: 0 } }], agents);

  return flattenPipelines(opened);
}

function loopsOf(definition: SavedDefinition, collapsed: string[] = []) {
  const { nodes, edges } = canvasOf(definition);

  return workspaceLoops(nodes, edges, new Set(collapsed));
}

describe("workspaceLoops", () => {
  it("gives a loop one chip holding the maximum on the closing call, named by its cards in order", () => {
    const { chips, closingEdgeIds } = loopsOf(looping);
    const [chip] = chips;

    assert.deepEqual([chip.edgeId, chip.pipelineId, chip.max, chip.dimmed], ["FL-1/e2", "FL-1", 4, false]);
    assert.deepEqual(chip.cards, ["Planner (planning)", "Builder (implementation)"]);
    assert.deepEqual([...closingEdgeIds], ["FL-1/e2"]);
  });

  it("falls back to the default maximum of 3 for a loop with no number yet", () => {
    assert.equal(loopsOf({ ...looping, loops: undefined }).chips[0].max, 3);
  });

  it("shows no chip without a cycle", () => {
    assert.deepEqual(loopsOf({ ...looping, edges: [looping.edges[0], looping.edges[2]], loops: undefined }).chips, []);
  });

  it("puts a read-only chip with the problem on the call back into the first card when the loop has no way in or more than one", () => {
    const noWayIn = { ...looping, edges: [looping.edges[0], { ...looping.edges[1], kind: "required" as const }], loops: undefined };
    const twoWays = { ...looping, edges: [{ ...looping.edges[0], kind: "optional" as const }, looping.edges[1]], loops: undefined };

    for (const definition of [noWayIn, twoWays]) {
      const { chips } = loopsOf(definition);

      assert.deepEqual(chips.map((chip) => chip.edgeId), ["FL-1/e2"]);
      assert.match(chips[0].note?.text ?? "", /^The loop through "Planner \(planning\)", "Builder \(implementation\)" has /);
    }
  });

  it("gives a read-only chip naming the problem, with the cards as drawn, when a call leaves the loop as a required one, and still knows the closing call", () => {
    const exitRequired = { ...looping, edges: [looping.edges[0], looping.edges[1], { ...looping.edges[2], kind: "required" as const }] };
    const { chips, closingEdgeIds } = loopsOf(exitRequired);

    assert.deepEqual(chips.map((chip) => chip.edgeId), ["FL-1/e2"]);
    assert.equal(chips[0].note?.text, 'The call from "Builder (implementation)" to "Builder (implementation)" leaves a loop, so it must be optional');
    assert.equal(chips[0].note?.title, 'The call from "Builder (implementation)" to "Builder (implementation)" leaves a loop, so it must be optional (the agent decides when to leave).');
    assert.deepEqual([...closingEdgeIds], ["FL-1/e2"]);
  });

  it("gives a read-only chip with core's problem on a closing call that is required", () => {
    const start = { ...looping.nodes[2], id: "start", position: { x: -300, y: 100 } };
    const entered = { id: "e0", from: "start", to: "develop", kind: "required" as const };
    const required = { ...looping, nodes: [start, ...looping.nodes], edges: [entered, looping.edges[0], { ...looping.edges[1], kind: "required" as const }], loops: undefined };
    const { chips, closingEdgeIds } = loopsOf(required);

    assert.deepEqual(chips.map((chip) => chip.edgeId), ["FL-1/e2"]);
    assert.match(chips[0].note?.text ?? "", /^The call from "Builder \(implementation\)" back to "Planner \(planning\)" closes a loop, so it must be optional$/);
    assert.match(chips[0].note?.title ?? "", /decides whether to go another round/);
    assert.equal(closingEdgeIds.size, 0);
  });

  it("leaves a valid fixed loop's chip editable, with no note", () => {
    assert.equal(loopsOf(looping).chips[0].note, null);
  });

  it("says the Coordinator decides on the closing call of an orchestrated flow's loop, read-only, with no maximum kept", () => {
    const { chips, closingEdgeIds } = loopsOf({ ...looping, kind: "orchestrated" });

    assert.equal(chips.length, 1);
    assert.deepEqual([chips[0].edgeId, chips[0].note?.text], ["FL-1/e2", "Coordinator decides"]);
    assert.match(chips[0].note?.title ?? "", /within its run limits and budgets/);
    assert.equal(closingEdgeIds.size, 0);
  });

  it("gives an orchestrated flow without a loop no chip", () => {
    assert.deepEqual(loopsOf({ ...looping, kind: "orchestrated", edges: [looping.edges[0], looping.edges[2]], loops: undefined }).chips, []);
  });

  it("shows none for a collapsed orchestrated or problem pipeline either", () => {
    const required = { ...looping, edges: [looping.edges[0], { ...looping.edges[1], kind: "required" as const }] };

    assert.deepEqual(loopsOf({ ...looping, kind: "orchestrated" }, ["FL-1"]).chips, []);
    assert.deepEqual(loopsOf(required, ["FL-1"]).chips, []);
  });

  it("shows none for a collapsed pipeline, whose cards are hidden, yet keeps its closing call known", () => {
    const { chips, closingEdgeIds } = loopsOf(looping, ["FL-1"]);

    assert.deepEqual(chips, []);
    assert.deepEqual([...closingEdgeIds], ["FL-1/e2"]);
  });

  it("moves with the cards", () => {
    const { nodes, edges } = canvasOf(looping);
    const [before] = workspaceLoops(nodes, edges, new Set()).chips;
    const sideways = nodes.map((node) => (node.id === "FL-1/review" ? { ...node, position: { x: node.position.x + 300, y: node.position.y } } : node));
    const upwards = nodes.map((node) => (node.id === "FL-1/develop" ? { ...node, position: { x: node.position.x, y: node.position.y - 300 } } : node));

    assert.notDeepEqual(workspaceLoops(sideways, edges, new Set()).chips[0].x, before.x);
    assert.notDeepEqual(workspaceLoops(upwards, edges, new Set()).chips[0].y, before.y);
  });
});

describe("dimmedChips", () => {
  it("dims the chips of the pipelines the search dimmed and leaves the others as they are", () => {
    const [chip] = loopsOf(looping).chips;

    assert.equal(dimmedChips([chip], new Set(["FL-1"]))[0].dimmed, true);
    assert.equal(dimmedChips([chip], new Set(["FL-2"]))[0], chip);
  });
});

describe("loopMaxOf", () => {
  it("takes a whole number from 1 to 20 and nothing else", () => {
    assert.deepEqual(["1", "3", "20", " 7 "].map(loopMaxOf), [1, 3, 20, 7]);
    assert.deepEqual(["", " ", "0", "21", "2.5", "-1", "abc"].map(loopMaxOf), [null, null, null, null, null, null, null]);
    assert.deepEqual([LEAST_LOOP_MAX, MOST_LOOP_MAX], [1, 20]);
  });
});
