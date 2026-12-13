import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { FlowDefinition } from "@powerloom/core/src/models/FlowDefinition";
import type { TaskBlockTask } from "@/models/TaskBlockTask";
import { blockStepsOf, stepAgentsOf, waitingStepsOf } from "./taskBlockSteps";

const at = { x: 0, y: 0 };

// The canvas lists Build before Plan, but Build waits for Plan.
const definition: FlowDefinition = {
  nodes: [
    { id: "build", type: "agent", agent: "builder", kind: "implementation", title: "Build", position: at },
    { id: "plan", type: "agent", agent: "planner", kind: "planning", title: "Plan", position: at },
  ],
  edges: [{ id: "e1", from: "plan", to: "build", kind: "required" }],
};

const agents = stepAgentsOf({ agents: [{ id: "planner", label: "Planner" }, { id: "builder", label: "Builder" }], colors: [{ id: "planner" }, { id: "builder" }] });

function task(id: string, nodeId: string, overrides: Partial<TaskBlockTask> = {}): TaskBlockTask {
  return { id, kind: "planning", status: "done", assignee: "agent:planner", heldBy: [], parentId: null, title: id, nodeId, data: { key: null, dependsOn: null }, updatedAt: "2026-11-08T10:00:00Z", lastRunAt: null, runs: [], ...overrides };
}

function stepsOf(tasks: TaskBlockTask[], status: "running" | "done" = "running") {
  return blockStepsOf({ id: "FX-1", status, tasks }, definition, agents);
}

describe("blockStepsOf", () => {
  it("leaves out a step only optional connections lead to while it has no task, and shows it once it has one", () => {
    const withDocs: FlowDefinition = { ...definition, nodes: [...definition.nodes, { id: "docs", type: "agent", agent: "writer", kind: "docs", title: "Docs", position: at }], edges: [...definition.edges, { id: "e2", from: "build", to: "docs", kind: "optional" }] };
    const docs = task("XT-9", "docs", { kind: "docs", assignee: "agent:writer", status: "open", data: { key: "FX-1:docs", dependsOn: null } });

    assert.deepEqual(blockStepsOf({ id: "FX-1", status: "running", tasks: [] }, withDocs, agents).map((step) => step.key), ["plan", "build"]);
    assert.deepEqual(blockStepsOf({ id: "FX-1", status: "running", tasks: [docs] }, withDocs, agents).map((step) => step.key), ["plan", "build", "docs"]);
  });

  it("times an in-progress step by its task's last run and any other step by the task's update", () => {
    const running = task("XT-1", "plan", { status: "in-progress", data: { key: "FX-1:plan", dependsOn: null }, lastRunAt: "2026-11-08T11:30:00Z" });
    const done = task("XT-2", "build", { data: { key: "FX-1:build", dependsOn: null }, lastRunAt: "2026-11-08T11:30:00Z" });
    const times = stepsOf([running, done]).map((step) => (step.type === "agent" ? step.updatedAt : null));

    assert.deepEqual(times, ["2026-11-08T11:30:00.000Z", "2026-11-08T10:00:00.000Z"]);
  });

  it("orders the agent steps as the flow runs them, not as the canvas lists them", () => {
    const steps = stepsOf([]);

    assert.deepEqual(steps.map((step) => step.key), ["plan", "build"]);
    assert.deepEqual(steps.map((step) => (step.type === "agent" ? step.number : 0)), [1, 2]);
  });

  it("puts a human task right after the step it follows", () => {
    const plan = task("XT-1", "plan", { data: { key: "FX-1:plan", dependsOn: null }, runs: [{ id: 19, outcome: "success" }] });
    const review = task("HT-2", "plan", { kind: "human", assignee: "human", status: "open", parentId: "XT-1" });
    const build = task("XT-3", "build", { kind: "implementation", assignee: "agent:builder", status: "open", data: { key: "FX-1:build", dependsOn: ["HT-2"] } });

    assert.deepEqual(stepsOf([plan, review, build]).map((step) => `${step.type}:${step.key}`), ["agent:plan", "human:HT-2", "agent:build"]);
  });

  it("shows the agent's name and its canvas colour, and the step's runs newest first", () => {
    const plan = task("XT-1", "plan", { data: { key: "FX-1:plan", dependsOn: null }, runs: [{ id: 19, outcome: "success" }, { id: 18, outcome: "failed" }] });
    const [first] = stepsOf([plan]);

    assert.equal(first.type, "agent");
    assert.equal(first.type === "agent" && first.agentLabel, "Planner");
    assert.equal(first.type === "agent" && first.color, "var(--series-1)");
    assert.deepEqual(first.type === "agent" && first.runs.map((run) => run.id), [19, 18]);
  });

  it("colours a step in the colour chosen for its agent, and the other steps by their slot", () => {
    const chosen = stepAgentsOf({ agents: [{ id: "planner", label: "Planner" }, { id: "builder", label: "Builder" }], colors: [{ id: "planner", color: "#12ab34" }, { id: "builder" }] });
    const steps = blockStepsOf({ id: "FX-1", status: "running", tasks: [] }, definition, chosen);

    assert.deepEqual(steps.map((step) => step.type === "agent" && step.color), ["#12ab34", "var(--series-2)"]);
  });

  it("shows each agent step's task title, and none for a step without a task", () => {
    const plan = task("XT-1", "plan", { title: "Add a slugify function with tests", data: { key: "FX-1:plan", dependsOn: null } });
    const [first, second] = stepsOf([plan]);

    assert.equal(first.type === "agent" && first.taskTitle, "Add a slugify function with tests");
    assert.equal(second.type === "agent" && second.taskId, null);
    assert.equal(second.type === "agent" && second.taskTitle, null);
  });

  it("tells a waiting human task from a closed one", () => {
    const open = task("HT-1", "plan", { kind: "human", assignee: "human", status: "open" });
    const closed = task("HT-2", "plan", { kind: "human", assignee: "human", status: "done" });

    assert.deepEqual(stepsOf([open, closed]).filter((step) => step.type === "human").map((step) => step.bucket), ["you", "done"]);
  });

  it("shows a question and a finding like a human task, each as its own kind, after the step of the task they came from", () => {
    const plan = task("XT-1", "plan", { data: { key: "FX-1:plan", dependsOn: null } });
    const question = task("Q-2", "plan", { kind: "question", assignee: "human", status: "open", parentId: "XT-1" });
    const finding = task("F-3", "plan", { kind: "finding", assignee: "human", status: "open", parentId: "XT-1" });
    const steps = stepsOf([plan, question, finding]);

    assert.deepEqual(steps.map((step) => `${step.type}:${step.key}`), ["agent:plan", "human:Q-2", "human:F-3", "agent:build"]);
    assert.deepEqual(steps.flatMap((step) => (step.type === "human" ? [step.kind] : [])), ["question", "finding"]);
    assert.deepEqual(steps.flatMap((step) => (step.type === "human" ? [step.bucket] : [])), ["you", "you"]);
  });

  it("keeps a human task's kind human", () => {
    const review = task("HT-1", "plan", { kind: "human", assignee: "human", status: "open" });

    assert.deepEqual(stepsOf([review]).flatMap((step) => (step.type === "human" ? [step.kind] : [])), ["human"]);
  });

  it("leaves out a deleted human task and keeps one of no step at the end", () => {
    const deleted = task("HT-1", "plan", { kind: "human", assignee: "human", status: "deleted" });
    const loose = task("HT-2", "gone", { kind: "human", assignee: "human", status: "open" });

    assert.deepEqual(stepsOf([deleted, loose]).map((step) => step.key), ["plan", "build", "HT-2"]);
  });

  it("gives a step without a task no bucket, so it shows only under All", () => {
    const [plan] = stepsOf([], "done");

    assert.equal(plan.bucket, null);
    assert.equal(plan.status, "skipped");
  });
});

describe("why a step waits (FX-286)", () => {
  const reason = "Budget exceeded: $5.95 of $5.00";
  const heldOf = (tasks: TaskBlockTask[]) => stepsOf(tasks).flatMap((step) => (step.type === "agent" ? [step.heldReasons] : []));

  it("names the reason its blocked task carries", () => {
    const refinement = task("XT-1", "plan", { kind: "refinement", status: "blocked", heldBy: [reason], data: { key: "FX-1:plan", dependsOn: null } });

    assert.deepEqual(heldOf([refinement]), [[reason], []]);
  });

  it("names what holds its open task, except that it waits for you (the items are listed first)", () => {
    const held = task("XT-1", "plan", { status: "open", heldBy: ["Waiting for you: Q-2", "provider limit"], data: { key: "FX-1:plan", dependsOn: null } });

    assert.deepEqual(heldOf([held]), [["provider limit"], []]);
  });

  it("says nothing for a step that is done, running or has no task", () => {
    const done = task("XT-1", "plan", { data: { key: "FX-1:plan", dependsOn: null }, heldBy: [reason] });
    const running = task("XT-2", "build", { status: "in-progress", data: { key: "FX-1:build", dependsOn: null } });

    assert.deepEqual(heldOf([done, running]), [[], []]);
    assert.deepEqual(heldOf([]), [[], []]);
  });
});

describe("the items an execution waits for (FX-236)", () => {
  const waiting = { id: "Q-9", kind: "question", status: "open", title: "Which plan?", pbiId: 7, flowExecutionId: null, parentId: "RT-7", updatedAt: "2026-12-10T08:00:00.000Z" };

  it("lists each as a blocking row of a person's question", () => {
    assert.deepEqual(waitingStepsOf([waiting, { ...waiting, id: "HT-1", kind: "human" }]).map((step) => [step.key, step.kind, step.bucket, step.blocking]), [["Q-9", "question", "you", true], ["HT-1", "human", "you", true]]);
  });

  it("leaves a listed item out of its node position, so it shows once", () => {
    const plan = task("XT-1", "plan", { data: { key: "FX-1:plan", dependsOn: null } });
    const asked = task("Q-9", "plan", { kind: "question", assignee: "human", status: "open", parentId: "XT-1" });
    const other = task("Q-10", "plan", { kind: "question", assignee: "human", status: "open", parentId: "XT-1" });
    const steps = blockStepsOf({ id: "FX-1", status: "running", tasks: [plan, asked, other] }, definition, agents, new Set(["Q-9"]));

    assert.deepEqual(steps.map((step) => step.key), ["plan", "Q-10", "build"]);
  });
});

describe("a worker's hand-off question the Coordinator decides", () => {
  // FX-304 / Q-39391-007
  it("is a person's row of its own kind that is still open to you, not a question", () => {
    const plan = task("XT-1", "plan", { data: { key: "FX-1:plan", dependsOn: null } });
    const handOff = task("Q-7", "plan", { kind: "question", assignee: "human", status: "open", parentId: "XT-1", title: "Start planning for Delivery: Plan the delta", data: { key: null, dependsOn: null, coordinatorHandOff: true } });

    assert.deepEqual(stepsOf([plan, handOff]).flatMap((step) => (step.type === "human" ? [[step.kind, step.bucket, step.title]] : [])), [["handoff", "you", "Start planning for Delivery: Plan the delta"]]);
  });

  it("is a question once it is the person's turn: in an Ask flow or when the Coordinator's caps name it", () => {
    const plan = task("XT-1", "plan", { data: { key: "FX-1:plan", dependsOn: null } });
    const handOff = task("Q-7", "plan", { kind: "question", assignee: "human", status: "open", parentId: "XT-1", data: { key: null, dependsOn: null } });

    assert.deepEqual(stepsOf([plan, handOff]).flatMap((step) => (step.type === "human" ? [step.kind] : [])), ["question"]);
  });
});

describe("a fact proposal", () => {
  it("is a person's row of its own kind, not a question", () => {
    const plan = task("XT-1", "plan", { data: { key: "FX-1:plan", dependsOn: null } });
    const fact = task("Q-5", "plan", { kind: "question", assignee: "human", status: "open", parentId: "XT-1", data: { key: null, dependsOn: null, factProposal: true } });

    assert.deepEqual(stepsOf([plan, fact]).flatMap((step) => (step.type === "human" ? [[step.kind, step.bucket]] : [])), [["fact", "you"]]);
  });
});
