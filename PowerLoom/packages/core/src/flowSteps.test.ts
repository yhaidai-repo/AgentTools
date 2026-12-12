import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { flowMarkersOf, flowStepsOf, type FlowTaskRow } from "./flowSteps";
import type { FlowDefinition } from "./models/FlowDefinition";

// plan → build (required) → review (optional); build → docs (optional).
const definition: FlowDefinition = {
  nodes: [
    { id: "plan", type: "agent", agent: "planner", kind: "planning", title: "Plan", position: { x: 1, y: 0 } },
    { id: "build", type: "agent", agent: "builder", kind: "implementation", title: "Build", position: { x: 2, y: 0 } },
    { id: "review", type: "agent", agent: "reviewer", kind: "review", title: "Review", position: { x: 3, y: 0 } },
    { id: "docs", type: "agent", agent: "writer", kind: "docs", title: "Docs", position: { x: 3, y: 1 } },
  ],
  edges: [
    { id: "e2", from: "plan", to: "build", kind: "required" },
    { id: "e3", from: "build", to: "review", kind: "optional" },
    { id: "e4", from: "build", to: "docs", kind: "optional" },
  ],
};

function task(id: string, kind: string, status: FlowTaskRow["status"], data: Record<string, unknown>, options: Partial<FlowTaskRow> = {}): FlowTaskRow {
  return { id, kind, status, assignee: "agent:someone", parentId: null, data, runs: 0, lastRunId: null, ...options };
}

// The steps mirror the backend's FlowSteps: the engine's task by its key, an agent-created task for an optional-only
// node by kind and parent, "pending" while running, "skipped" once finished.
// develop → review (required); review → develop (optional, goes another round).
const looping: FlowDefinition = {
  nodes: [
    { id: "develop", type: "agent", agent: "dev", kind: "develop", title: "Develop", position: { x: 1, y: 0 } },
    { id: "review", type: "agent", agent: "rev", kind: "review", title: "Review", position: { x: 2, y: 0 } },
  ],
  edges: [
    { id: "e1", from: "develop", to: "review", kind: "required" },
    { id: "e2", from: "review", to: "develop", kind: "optional" },
  ],
  loops: [{ closingEdge: "e2" }],
};

// The entry may call scout (optional) and build (required): neither is a step the execution waits for.
const orchestrated: FlowDefinition = {
  kind: "orchestrated",
  nodes: [
    { id: "coordinate", type: "agent", agent: "coordinator", kind: "coordination", title: "Coordinate", position: { x: 1, y: 0 }, entry: true },
    { id: "build", type: "agent", agent: "builder", kind: "implementation", title: "Build", position: { x: 2, y: 0 } },
    { id: "scout", type: "agent", agent: "scout", kind: "research", title: "Research", position: { x: 2, y: 1 } },
  ],
  edges: [
    { id: "e1", from: "coordinate", to: "build", kind: "required", mode: "task" },
    { id: "e2", from: "coordinate", to: "scout", kind: "optional" },
  ],
};

describe("flowStepsOf in an orchestrated flow", () => {
  const entry = task("CT-1", "coordination", "in-progress", { flowExecutionId: "FX-001", flowNodeId: "coordinate", key: "FX-001:coordinate" });

  it("skips a worker without a task while the execution runs, and attributes none to it through an edge", () => {
    const unkeyed = task("RT-1", "research", "open", { flowExecutionId: "FX-001" }, { parentId: "CT-1" });

    assert.deepEqual(flowStepsOf("FX-001", "running", orchestrated, [entry, unkeyed]).map((step) => [step.nodeId, step.itemId, step.status]), [["coordinate", "CT-1", "in-progress"], ["build", null, "skipped"], ["scout", null, "skipped"]]);
  });

  it("shows a worker's task once the entry made it, and the entry as pending until it has one", () => {
    const built = task("XT-1", "implementation", "open", { flowExecutionId: "FX-001", flowNodeId: "build", key: "FX-001:build" });

    assert.deepEqual(flowStepsOf("FX-001", "running", orchestrated, [built]).map((step) => [step.nodeId, step.status]), [["coordinate", "pending"], ["build", "open"], ["scout", "skipped"]]);
  });
});

describe("flowStepsOf in a loop", () => {
  it("shows the latest round's task of each loop node, with its round", () => {
    const tasks = [
      task("T-1", "develop", "done", { flowExecutionId: "FX-001", flowNodeId: "develop", key: "FX-001:develop", flowRound: 1 }),
      task("T-2", "review", "done", { flowExecutionId: "FX-001", flowNodeId: "review", key: "FX-001:review", flowRound: 1 }),
      task("T-3", "develop", "open", { flowExecutionId: "FX-001", flowNodeId: "develop", key: "FX-001:develop:r2", flowRound: 2 }),
    ];

    assert.deepEqual(flowStepsOf("FX-001", "running", looping, tasks).map((step) => [step.nodeId, step.itemId, step.status, step.round]), [["develop", "T-3", "open", 2], ["review", "T-2", "done", 1]]);
  });

  it("keeps a node outside every loop without a round", () => {
    const tasks = [task("XT-1-001", "planning", "done", { flowExecutionId: "FX-001", flowNodeId: "plan", key: "FX-001:plan" })];

    assert.equal(flowStepsOf("FX-001", "running", definition, tasks)[0].round, undefined);
  });
});

// The execution is the item's column, the node and round are in its data.
function markedTask(data: unknown, flowExecutionId: string | null = "FX-001") {
  return { flowExecutionId, data };
}

describe("flowMarkersOf with a round", () => {
  it("reads the round a loop task carries and leaves it out otherwise", () => {
    assert.deepEqual(flowMarkersOf(markedTask({ flowNodeId: "develop", flowRound: 2 })), { flowExecutionId: "FX-001", flowNodeId: "develop", flowRound: 2 });
    assert.deepEqual(flowMarkersOf(markedTask({ flowNodeId: "develop" })), { flowExecutionId: "FX-001", flowNodeId: "develop" });
    assert.deepEqual(flowMarkersOf(markedTask({ flowNodeId: "develop", flowRound: "2" })), { flowExecutionId: "FX-001", flowNodeId: "develop" });
  });
});

describe("flowStepsOf", () => {
  it("shows the engine's task of each node and pending for the rest while running", () => {
    const tasks = [task("XT-1-001", "planning", "done", { flowExecutionId: "FX-001", flowNodeId: "plan", key: "FX-001:plan" }, { assignee: "agent:planner", runs: 2, lastRunId: 42 })];

    assert.deepEqual(flowStepsOf("FX-001", "running", definition, tasks), [
      { nodeId: "plan", itemId: "XT-1-001", status: "done", runs: 2, lastRunId: 42, agent: "planner", kind: "planning" },
      { nodeId: "build", itemId: null, status: "pending", runs: 0, lastRunId: null, agent: "builder", kind: "implementation" },
      { nodeId: "review", itemId: null, status: "pending", runs: 0, lastRunId: null, agent: "reviewer", kind: "review" },
      { nodeId: "docs", itemId: null, status: "pending", runs: 0, lastRunId: null, agent: "writer", kind: "docs" },
    ]);
  });

  it("reads optional-not-called for a step only optional calls lead to once every caller is done, pending before, skipped when finished", () => {
    const keyed = (node: string) => ({ flowExecutionId: "FX-001", flowNodeId: node, key: `FX-001:${node}` });
    const statusesOf = (status: "running" | "done", build: FlowTaskRow["status"]) => flowStepsOf("FX-001", status, definition, [task("XT-1-001", "planning", "done", keyed("plan")), task("XT-1-002", "implementation", build, keyed("build"))]).map((step) => [step.nodeId, step.status]);

    assert.deepEqual(statusesOf("running", "open"), [["plan", "done"], ["build", "open"], ["review", "pending"], ["docs", "pending"]]);
    assert.deepEqual(statusesOf("running", "blocked"), [["plan", "done"], ["build", "blocked"], ["review", "pending"], ["docs", "pending"]]);
    assert.deepEqual(statusesOf("running", "done"), [["plan", "done"], ["build", "done"], ["review", "optional-not-called"], ["docs", "optional-not-called"]]);
    assert.deepEqual(statusesOf("done", "done"), [["plan", "done"], ["build", "done"], ["review", "skipped"], ["docs", "skipped"]]);
  });

  it("reads optional-not-called for a step only a never-called optional step leads to, at any depth", () => {
    const chain: FlowDefinition = {
      nodes: [
        { id: "plan", type: "agent", agent: "planner", kind: "planning", title: "Plan", position: { x: 1, y: 0 } },
        { id: "research", type: "agent", agent: "researcher", kind: "research", title: "Research", position: { x: 2, y: 0 } },
        { id: "tech-writer", type: "agent", agent: "writer", kind: "docs", title: "Tech-writer", position: { x: 3, y: 0 } },
        { id: "polish", type: "agent", agent: "polisher", kind: "polish", title: "Polish", position: { x: 4, y: 0 } },
      ],
      edges: [
        { id: "e1", from: "plan", to: "research", kind: "optional" },
        { id: "e2", from: "research", to: "tech-writer", kind: "optional" },
        { id: "e3", from: "tech-writer", to: "polish", kind: "optional" },
      ],
    };
    const planned = (status: FlowTaskRow["status"]) => [task("XT-1-001", "planning", status, { flowExecutionId: "FX-001", flowNodeId: "plan", key: "FX-001:plan" })];
    const statusesOf = (status: FlowTaskRow["status"]) => flowStepsOf("FX-001", "running", chain, planned(status)).map((step) => [step.nodeId, step.status]);

    assert.deepEqual(statusesOf("done"), [["plan", "done"], ["research", "optional-not-called"], ["tech-writer", "optional-not-called"], ["polish", "optional-not-called"]]);
    assert.deepEqual(statusesOf("open"), [["plan", "open"], ["research", "pending"], ["tech-writer", "pending"], ["polish", "pending"]]);
  });

  it("keeps a step pending while its optional caller was called and is not done", () => {
    const chain: FlowDefinition = {
      nodes: [
        { id: "plan", type: "agent", agent: "planner", kind: "planning", title: "Plan", position: { x: 1, y: 0 } },
        { id: "research", type: "agent", agent: "researcher", kind: "research", title: "Research", position: { x: 2, y: 0 } },
        { id: "tech-writer", type: "agent", agent: "writer", kind: "docs", title: "Tech-writer", position: { x: 3, y: 0 } },
      ],
      edges: [
        { id: "e1", from: "plan", to: "research", kind: "optional" },
        { id: "e2", from: "research", to: "tech-writer", kind: "optional" },
      ],
    };
    const tasks = [task("XT-1-001", "planning", "done", { flowExecutionId: "FX-001", flowNodeId: "plan", key: "FX-001:plan" }), task("XT-1-002", "research", "open", { flowExecutionId: "FX-001", flowNodeId: "research", key: "FX-001:research" })];

    assert.deepEqual(flowStepsOf("FX-001", "running", chain, tasks).map((step) => [step.nodeId, step.status]), [["plan", "done"], ["research", "open"], ["tech-writer", "pending"]]);
  });

  it("keeps a step with a required caller pending, however done the others are", () => {
    const tasks = [task("XT-1-001", "planning", "done", { flowExecutionId: "FX-001", flowNodeId: "plan", key: "FX-001:plan" })];

    assert.equal(flowStepsOf("FX-001", "running", definition, tasks).find((step) => step.nodeId === "build")?.status, "pending");
  });

  it("marks a step whose task is open again after a failed run, and only that one", () => {
    const keyed = (node: string) => ({ flowExecutionId: "FX-001", flowNodeId: node, key: `FX-001:${node}` });
    const tasks = [task("XT-1-001", "planning", "open", keyed("plan"), { hasFailed: true }), task("XT-1-002", "implementation", "open", keyed("build"))];
    const steps = flowStepsOf("FX-001", "failed", definition, tasks);

    assert.deepEqual(steps.map((step) => [step.nodeId, step.hasFailed ?? false]), [["plan", true], ["build", false], ["review", false], ["docs", false]]);
  });

  it("attributes an agent-created task to the optional-only node of its kind under its parent, and skips the others once finished", () => {
    const tasks = [
      task("XT-1-001", "planning", "done", { flowExecutionId: "FX-001", flowNodeId: "plan", key: "FX-001:plan" }, { runs: 1 }),
      task("XT-1-002", "implementation", "done", { flowExecutionId: "FX-001", flowNodeId: "build", key: "FX-001:build" }, { runs: 1 }),
      // Created by the builder's run inside the execution: no key, the parent's markers.
      task("XT-1-003", "review", "open", { flowExecutionId: "FX-001", flowNodeId: "build" }, { parentId: "XT-1-002", assignee: "agent:*" }),
      // Another execution's task of the same kind doesn't count.
      task("XT-1-004", "docs", "done", { flowExecutionId: "FX-002", flowNodeId: "build" }, { parentId: "XT-1-009" }),
    ];

    assert.deepEqual(flowStepsOf("FX-001", "done", definition, tasks).map((step) => [step.nodeId, step.itemId, step.status, step.agent]), [
      ["plan", "XT-1-001", "done", "someone"],
      ["build", "XT-1-002", "done", "someone"],
      ["review", "XT-1-003", "open", "reviewer"],
      ["docs", null, "skipped", "writer"],
    ]);
  });

  it("marks the step whose task waits behind an open review of the execution, until the review closes", () => {
    const planned = task("XT-1-001", "planning", "done", { flowExecutionId: "FX-001", flowNodeId: "plan", key: "FX-001:plan" });
    const build = (status: FlowTaskRow["status"]) => task("XT-1-002", "implementation", status, { flowExecutionId: "FX-001", flowNodeId: "build", key: "FX-001:build", dependsOn: ["XT-1-001", "HT-1-003"] });
    const review = (status: FlowTaskRow["status"]) => task("HT-1-003", "human", status, { flowExecutionId: "FX-001", flowNodeId: "plan" }, { assignee: "human", parentId: "XT-1-001" });
    const awaiting = (tasks: FlowTaskRow[]) => flowStepsOf("FX-001", "running", definition, tasks).map((step) => step.awaitsApproval);

    assert.deepEqual(awaiting([planned, build("open"), review("open")]), [undefined, "HT-1-003", undefined, undefined]);
    assert.deepEqual(awaiting([planned, build("blocked"), review("open")]), [undefined, "HT-1-003", undefined, undefined]);
    assert.deepEqual(awaiting([planned, build("open"), review("done")]), [undefined, undefined, undefined, undefined]);
    assert.deepEqual(awaiting([planned, build("in-progress"), review("open")]), [undefined, undefined, undefined, undefined]);
  });

  it("gives a step the person's tasks its task waits for", () => {
    const plan = task("XT-1-001", "planning", "open", { flowExecutionId: "FX-001", flowNodeId: "plan", key: "FX-001:plan" }, { heldBy: ["Waiting for Q-1"], waitsOnPeople: [{ id: "Q-1", kind: "question", status: "open", title: "Which one?", pbiId: 1, flowExecutionId: null, parentId: null }] });

    assert.deepEqual(flowStepsOf("FX-001", "running", definition, [plan]).map((step) => step.waitsOnPeople), [["Q-1"], undefined, undefined, undefined]);
  });

  it("gives a step the agent tasks its task waits for, not the person's", () => {
    const plan = task("XT-1-001", "planning", "open", { flowExecutionId: "FX-001", flowNodeId: "plan", key: "FX-001:plan" }, { openDependencies: ["XT-1-002", "Q-1"] });
    const build = task("XT-1-002", "implementation", "in-progress", { flowExecutionId: "FX-001", flowNodeId: "build", key: "FX-001:build" });
    const question = task("Q-1", "question", "open", {}, { assignee: "human" });

    assert.deepEqual(flowStepsOf("FX-001", "running", definition, [plan, build, question]).map((step) => step.waitsOnTasks), [["XT-1-002"], undefined, undefined, undefined]);
  });

  it("shows a deleted node task as the node's, and never attributes a deleted agent-created task", () => {
    const tasks = [
      task("XT-1-001", "planning", "done", { flowExecutionId: "FX-001", flowNodeId: "plan", key: "FX-001:plan" }),
      task("XT-1-002", "implementation", "deleted", { flowExecutionId: "FX-001", flowNodeId: "build", key: "FX-001:build" }),
      task("XT-1-003", "review", "deleted", { flowExecutionId: "FX-001", flowNodeId: "build" }, { parentId: "XT-1-002" }),
    ];

    assert.deepEqual(flowStepsOf("FX-001", "failed", definition, tasks).map((step) => [step.nodeId, step.itemId, step.status]), [
      ["plan", "XT-1-001", "done"],
      ["build", "XT-1-002", "deleted"],
      ["review", null, "skipped"],
      ["docs", null, "skipped"],
    ]);
  });
});

describe("flowMarkersOf", () => {
  it("reads both markers or nothing", () => {
    assert.deepEqual(flowMarkersOf(markedTask({ flowNodeId: "plan", key: "FX-001:plan" })), { flowExecutionId: "FX-001", flowNodeId: "plan" });
    assert.equal(flowMarkersOf(markedTask({})), null);
    assert.equal(flowMarkersOf(markedTask({ flowNodeId: "plan" }, null)), null);
    assert.equal(flowMarkersOf(markedTask(null)), null);
  });
});
