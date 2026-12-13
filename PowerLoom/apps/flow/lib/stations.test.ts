import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { FlowDefinition } from "@powerloom/core/src/models/FlowDefinition";
import type { FlowAgent } from "@/models/FlowAgent";
import { stationState, stationsOf, topologicalOrder } from "./stations";
import type { ExecutionView, RunView, StepView } from "./views";

const at = { x: 0, y: 0 };

const definition: FlowDefinition = {
  nodes: [
    { id: "build", type: "agent", agent: "builder", kind: "implementation", title: "Build", runs: 1, position: at },
    { id: "plan", type: "agent", agent: "planner", kind: "planning", title: "Plan", runs: 1, position: at },
    { id: "research", type: "agent", agent: "researcher", kind: "research", title: "Research", runs: 1, position: at },
  ],
  edges: [
    { id: "e2", from: "plan", to: "build", kind: "required" },
    { id: "e3", from: "plan", to: "research", kind: "optional" },
  ],
};

const agents: FlowAgent[] = [
  { id: "planner", label: "Planner", description: "", enabled: true, handles: ["planning"], canAssign: ["research"] },
  { id: "builder", label: "Builder", description: "", enabled: false, handles: ["implementation"], canAssign: [] },
  { id: "researcher", label: "Researcher", description: "", enabled: true, handles: ["research"], canAssign: [] },
];

function step(nodeId: string, agent: string, status: StepView["status"], itemId: string | null = `XT-${nodeId}`): StepView {
  return { nodeId, itemId, status, runs: 0, lastRunId: null, agent, kind: "k", taskUrl: null, runUrl: null, agentUrl: "" };
}

function run(runId: number, nodeId: string, seconds: number): RunView {
  return { runId, parentRunId: null, askedByRunId: null, isLiveSession: false, agent: "a", taskId: "t", taskTitle: "t", nodeId, outcome: "success", error: null, startedAt: "", endedAt: null, resultStatus: null, resultBody: null, resultItemsBody: null, outputs: [], estimate: null, seconds, taskUrl: "", runUrl: "" };
}

function execution(status: ExecutionView["status"], steps: StepView[], runs: RunView[] = []): ExecutionView {
  return { id: "FX-1", flowId: "f", flowName: "F", flowVersion: 1, status, error: null, startedAt: "", finishedAt: null, target: { kind: "task", label: "", url: "" }, title: "", definition, steps, runs, loops: [], progress: { done: 0, total: 0 }, usage: { runs: 0, tokens: 0, costUsd: 0, durationMs: 0, workingMs: 0 }, startedBy: null, startedOverAs: null, bugs: [], attention: { runInProgress: false, startable: false, waitingForItemId: null, heldReasons: [] } };
}

describe("stationsOf an optional step nobody called", () => {
  it("is a skipped station that says optional, not called, where a pending one is ahead", () => {
    const steps = [step("plan", "planner", "done"), step("build", "builder", "open"), step("research", "researcher", "pending", null)];
    const called = stationsOf(execution("running", [step("plan", "planner", "done"), step("build", "builder", "done"), step("research", "researcher", "optional-not-called", null)]), agents);
    const waiting = stationsOf(execution("running", steps), agents);

    assert.deepEqual(called.filter((station) => station.key === "research").map((station) => [station.state, station.detail]), [["skipped", "optional, not called"]]);
    assert.deepEqual(waiting.filter((station) => station.key === "research").map((station) => station.state), ["ahead"]);
  });
});

describe("topologicalOrder", () => {
  it("puts a node after the nodes that feed it, whatever the definition's order", () => {
    assert.deepEqual(topologicalOrder(definition), ["plan", "build", "research"]);
  });

  it("lists a node no edge holds back first and the nodes of a cycle in the definition's order, instead of looping", () => {
    const cycle: FlowDefinition = { ...definition, edges: [{ id: "a", from: "build", to: "plan", kind: "required" }, { id: "b", from: "plan", to: "build", kind: "required" }] };

    assert.deepEqual(topologicalOrder(cycle), ["research", "build", "plan"]);
  });
});

describe("stationState", () => {
  it("is passed for a done task, current for one an agent will work on or works on, ahead for a step without a task yet", () => {
    assert.equal(stationState("done", "running"), "passed");
    assert.equal(stationState("in-progress", "running"), "current");
    assert.equal(stationState("open", "running"), "current");
    assert.equal(stationState("blocked", "running"), "current");
    assert.equal(stationState("pending", "running"), "ahead");
  });

  it("is failed for a task that was cancelled or deleted while the execution did not stop on purpose", () => {
    assert.equal(stationState("cancelled", "failed"), "failed");
    assert.equal(stationState("deleted", "running"), "failed");
  });

  it("is cancelled for a task the execution's cancel stopped", () => {
    assert.equal(stationState("cancelled", "cancelled"), "cancelled");
  });

  it("is skipped for a step an execution that is over never reached or did not finish", () => {
    assert.equal(stationState("skipped", "done"), "skipped");
    assert.equal(stationState("pending", "failed"), "skipped");
    assert.equal(stationState("in-progress", "failed"), "skipped");
  });
});

describe("stationsOf", () => {
  it("draws one station per agent node in topological order, several current for parallel work", () => {
    const view = execution("running", [step("build", "builder", "pending", null), step("plan", "planner", "done"), step("research", "researcher", "in-progress")]);
    const stations = stationsOf(view, agents);

    assert.deepEqual(stations.map((station) => [station.name, station.state]), [["Planner", "passed"], ["Builder", "ahead"], ["Researcher", "current"]]);
  });

  it("shows the time and runs of the node's runs, and skipped for a node that never ran", () => {
    const view = execution("done", [step("plan", "planner", "done"), step("build", "builder", "done"), step("research", "researcher", "skipped", null)], [run(1, "plan", 90), run(2, "plan", 30), run(3, "build", 20)]);
    const [plan, build, research] = stationsOf(view, agents);

    assert.equal(plan.detail, "2m 0s · 2 runs");
    assert.equal(build.detail, "20s · 1 run");
    assert.equal(research.detail, "skipped");
  });

  it("says cancelled, not skipped, for a step the execution's cancel stopped", () => {
    const view = execution("cancelled", [step("plan", "planner", "cancelled"), step("build", "builder", "pending", null), step("research", "researcher", "skipped", null)]);

    assert.deepEqual(stationsOf(view, agents).map((station) => [station.state, station.detail]), [["cancelled", "cancelled"], ["skipped", "skipped"], ["skipped", "skipped"]]);
  });

  it("notes a step that waits for a disabled agent, and a blocked one, only while the execution runs", () => {
    const steps = [step("plan", "planner", "blocked"), step("build", "builder", "open"), step("research", "researcher", "pending", null)];
    const running = stationsOf(execution("running", steps), agents);
    const stopped = stationsOf(execution("failed", steps), agents);

    assert.deepEqual(running.map((station) => station.note), ["blocked", "agent disabled", null]);
    assert.deepEqual(stopped.map((station) => station.note), [null, null, null]);
  });

  it("notes a step that waits behind a review, ahead of a disabled agent, only while the execution runs", () => {
    const waiting = { ...step("build", "builder", "open"), awaitsApproval: "HT-1" };
    const steps = [step("plan", "planner", "done"), waiting, step("research", "researcher", "pending", null)];

    assert.deepEqual(stationsOf(execution("running", steps), agents).map((station) => station.note), [null, "waiting for approval", null]);
    assert.equal(stationsOf(execution("failed", steps), agents)[1].note, null);
  });

  it("marks a disabled agent that waits without a task yet", () => {
    const view = execution("running", [step("plan", "planner", "done"), step("build", "builder", "pending", null), step("research", "researcher", "pending", null)]);

    assert.equal(stationsOf(view, agents)[1].note, "agent disabled");
  });
});
