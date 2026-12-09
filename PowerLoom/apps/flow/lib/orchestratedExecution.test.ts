import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { FlowDefinition } from "@powerloom/core/src/models/FlowDefinition";
import type { FlowAgent } from "@/models/FlowAgent";
import type { TaskBlockTask } from "@/models/TaskBlockTask";
import { stepCardLook } from "./executionCards";
import { diagramColumnsOf, diagramLayoutOf } from "./executionDiagram";
import { followingOf, rerunPlanOf, startOverMessage } from "./executionRerun";
import { drawnSignature } from "./executionRuns";
import { firstAgentKind, firstAgentNode } from "./firstAgent";
import { stationsOf, topologicalOrder } from "./stations";
import { blockStepsOf } from "./taskBlockSteps";
import type { ExecutionView, StepView } from "./views";

// An orchestrated flow's edges are what its entry may call (every node connected to it, also through a worker's edge), the order the work is
// meant to go in, never a sequence the engine runs. Here a worker's edge leads on to another worker (review → build), the entry sits last on
// the canvas and no edge reaches audit.
const at = { x: 0, y: 0 };

function node(id: string, entry?: boolean) {
  return { id, type: "agent" as const, agent: `${id}-agent`, kind: `${id}-kind`, title: id, position: at, ...(entry ? { entry } : {}) };
}

const definition: FlowDefinition = {
  kind: "orchestrated",
  nodes: [node("build"), node("review"), node("audit"), node("coordinate", true)],
  edges: [
    { id: "e1", from: "coordinate", to: "build", kind: "required", mode: "task" },
    { id: "e2", from: "coordinate", to: "review", kind: "required" },
    { id: "e3", from: "review", to: "build", kind: "required" },
  ],
};

const labels = new Map(definition.nodes.map((candidate) => [candidate.agent, candidate.id]));

function step(nodeId: string, status: StepView["status"], itemId: string | null = null): StepView {
  return { nodeId, itemId, status, runs: 0, lastRunId: null, agent: `${nodeId}-agent`, kind: `${nodeId}-kind`, taskUrl: null, runUrl: null, agentUrl: "" };
}

function execution(status: ExecutionView["status"], steps: StepView[]): ExecutionView {
  return { id: "FX-1", flowId: "f", flowName: "F", flowVersion: 1, status, error: null, startedAt: "", finishedAt: null, target: { kind: "task", label: "CT-1", url: "" }, title: "CT-1", definition, steps, runs: [], loops: [], progress: { done: 0, total: 0 }, usage: { runs: 0, tokens: 0, costUsd: 0, durationMs: 0 }, startedBy: null, startedOverAs: null, bugs: [], attention: { runInProgress: false, startable: false, waitingForItemId: null, heldReasons: [] } };
}

const running = execution("running", [step("build", "skipped"), step("review", "skipped"), step("audit", "skipped"), step("coordinate", "in-progress", "CT-1")]);

describe("an orchestrated flow's first agent", () => {
  it("is the entry, whatever the edges and the canvas order", () => {
    assert.equal(firstAgentNode(definition)?.id, "coordinate");
    assert.equal(firstAgentKind(definition), "coordinate-kind");
  });

  it("is none without exactly one entry", () => {
    assert.equal(firstAgentKind({ ...definition, nodes: [node("build"), node("review")] }), null);
  });
});

describe("an orchestrated execution's steps and diagram", () => {
  it("lists the entry first, then the others as the definition has them", () => {
    assert.deepEqual(topologicalOrder(definition), ["coordinate", "build", "review", "audit"]);
  });

  it("draws the entry, every other agent in one column after it, and what the entry may call, the entry's own calls dashed and a worker's as saved, each from the node its edge leaves", () => {
    assert.deepEqual(diagramColumnsOf(definition), [["coordinate"], ["build", "review", "audit"]]);
    assert.deepEqual(diagramLayoutOf(definition).connectors.map((connector) => [connector.id, connector.from, connector.to, connector.kind]), [["e1", "coordinate", "build", "optional"], ["e2", "coordinate", "review", "optional"], ["e3", "review", "build", "required"]]);
  });

  it("reads a worker without a task as one that may be called while it runs, and as without a task afterwards", () => {
    assert.equal(stepCardLook("skipped", "running", [], false, true).line, "may be called");
    assert.equal(stepCardLook("skipped", "done", [], false, true).line, "no task");
    assert.deepEqual(stationsOf(running, [] as FlowAgent[]).map((station) => [station.key, station.state, station.detail]), [["coordinate", "current", ""], ["build", "skipped", "may be called"], ["review", "skipped", "may be called"], ["audit", "skipped", "may be called"]]);
  });

  it("leaves the workers without a task out of a task block's steps", () => {
    const entryTask = { id: "CT-1", kind: "coordinate-kind", status: "in-progress", assignee: "agent:coordinate-agent", parentId: null, data: { key: "FX-1:coordinate" }, runs: [], nodeId: "coordinate", title: "Coordinate", updatedAt: "2026-11-26T09:00:00Z" } as unknown as TaskBlockTask;
    const steps = blockStepsOf({ id: "FX-1", status: "running", tasks: [entryTask] }, definition, { labels, colors: [] });

    assert.deepEqual(steps.map((block) => block.key), ["coordinate"]);
  });
});

describe("re-running an orchestrated execution", () => {
  it("names no step as following another", () => {
    assert.deepEqual(followingOf(definition, ["coordinate", "review"], definition.nodes.map((candidate) => ({ nodeId: candidate.id, name: candidate.id }))), []);
  });

  it("says Re-run runs the entry, which may call the others", () => {
    assert.match(startOverMessage(running, labels), /\(coordinate first, which may call build, review, audit\)/);
  });

  it("is not refused for a worker's deleted task", () => {
    const failed = execution("failed", [step("coordinate", "blocked", "CT-1"), step("build", "deleted", "XT-1")]);

    assert.equal(rerunPlanOf(failed, labels).kind, "stopped");
  });
});

describe("drawnSignature", () => {
  it("changes when an agent session or an item of the execution does, with the same runs", () => {
    assert.notEqual(drawnSignature({ runs: [], coordinationSignature: "12:running|CT-1:in-progress" }), drawnSignature({ runs: [], coordinationSignature: "12:success|CT-1:in-progress" }));
  });
});
