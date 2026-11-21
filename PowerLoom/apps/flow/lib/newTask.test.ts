import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { FlowDefinition } from "@powerloom/core/src/models/FlowDefinition";
import { flowAgentOf, flowsForNewTask, newTaskChoiceOf, newTaskUrl, scopedFlowId } from "./newTask";

const at = { x: 0, y: 0 };

const planning: FlowDefinition = { nodes: [{ id: "plan", type: "agent", agent: "planner", kind: "planning", title: "Plan", runs: 1, position: at }], edges: [] };

const flows = [
  { id: "FL-1", name: "Plan it", definition: planning },
  { id: "FL-2", name: "Empty", definition: { nodes: [], edges: [] } },
];

describe("newTaskUrl", () => {
  it("opens New task for the flow, or for none without one", () => {
    assert.equal(newTaskUrl("FL-1"), "/tasks/new?flow=FL-1");
    assert.equal(newTaskUrl(""), "/tasks/new");
  });

  it("encodes the flow id", () => {
    assert.equal(newTaskUrl("a b"), "/tasks/new?flow=a%20b");
  });
});

describe("scopedFlowId", () => {
  it("is the flow of a flow scope and empty under any other", () => {
    assert.equal(scopedFlowId({ kind: "flow", id: "FL-1", label: "Plan it" }), "FL-1");
    assert.equal(scopedFlowId({ kind: "execution", id: "FX-1", label: "FX-1" }), "");
    assert.equal(scopedFlowId(null), "");
  });
});

describe("flowsForNewTask", () => {
  it("leaves out a flow without agents, which has no type to give a task", () => {
    assert.deepEqual(flowsForNewTask(flows).map((flow) => flow.id), ["FL-1"]);
  });
});

describe("newTaskChoiceOf", () => {
  it("fixes the type to the flow's first agent's", () => {
    assert.deepEqual(newTaskChoiceOf(flows, "FL-1"), { kind: "flow", flowId: "FL-1", type: "planning" });
  });

  it("offers every type without a flow", () => {
    assert.deepEqual(newTaskChoiceOf(flows, ""), { kind: "none" });
  });

  it("is missing for a flow the vault does not have or one without agents", () => {
    assert.deepEqual(newTaskChoiceOf(flows, "FL-9"), { kind: "missing" });
    assert.deepEqual(newTaskChoiceOf(flows, "FL-2"), { kind: "missing" });
  });
});

describe("flowAgentOf", () => {
  it("is the agent of the chosen flow's first node, and none without a flow", () => {
    assert.equal(flowAgentOf(flows, newTaskChoiceOf(flows, "FL-1")), "planner");
    assert.equal(flowAgentOf(flows, newTaskChoiceOf(flows, "")), undefined);
  });
});
