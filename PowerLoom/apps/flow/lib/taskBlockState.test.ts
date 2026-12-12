import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ExecutionState } from "@powerloom/core/src/flows";
import type { ExecutionAttention } from "@powerloom/core/src/models/ExecutionAttention";
import type { FlowDefinition } from "@powerloom/core/src/models/FlowDefinition";
import type { FlowExecutionStep } from "@powerloom/core/src/models/FlowExecutionStep";
import type { PersonItem } from "@powerloom/core/src/models/PersonItem";
import type { TaskBlockRow } from "@/models/TaskBlockRow";
import { stepAgentsOf } from "./taskBlockSteps";
import { executionBlockOf } from "./taskBlockState";

const at = { x: 0, y: 0 };
const definition: FlowDefinition = { nodes: [{ id: "refine", type: "agent", agent: "refiner", kind: "refinement", title: "Refine", position: at }], edges: [] };
const agents = stepAgentsOf({ agents: [{ id: "refiner", label: "Refinement" }], colors: [{ id: "refiner" }] });
const badge = { tone: "blocked", label: "blocked" };
const idle: ExecutionAttention = { runInProgress: false, startable: false, waitingForItemId: null, heldReasons: [] };

function row(changes: Partial<TaskBlockRow> = {}): TaskBlockRow {
  return { id: "FX-286", flowName: "Refine", status: "running", targetKind: "task", pbiId: null, itemId: "RT-1", targetTitle: "Refine it", targetDeleted: false, startedOverAs: null, startedAt: new Date("2026-12-10T08:00:00Z"), lastChangeAt: "2026-12-10T09:00:00Z", waitsOnYou: false, definition, tasks: [], ...changes };
}

function step(status: FlowExecutionStep["status"]): FlowExecutionStep {
  return { nodeId: "refine", itemId: "RT-1", status, runs: 1, lastRunId: 7, agent: "refiner", kind: "refinement" };
}

function stateOf(status: FlowExecutionStep["status"], attention: Partial<ExecutionAttention> = {}): ExecutionState {
  return { steps: [step(status)], attention: { ...idle, ...attention } };
}

const offersContinue = (changes: Partial<TaskBlockRow>, state?: ExecutionState) => executionBlockOf(row(changes), agents, badge, state).offersContinue;

describe("an execution block's Continue", () => {
  it("is offered on a running execution whose step stopped with a reason (FX-286)", () => {
    assert.equal(offersContinue({}, stateOf("blocked")), true);
  });

  it("is not offered while a step runs or an agent run works", () => {
    assert.equal(offersContinue({}, stateOf("in-progress")), false);
    assert.equal(offersContinue({}, stateOf("blocked", { runInProgress: true })), false);
  });

  it("is not offered on a running execution whose state was not read, or whose step waits for a person", () => {
    assert.equal(offersContinue({}), false);
    assert.equal(offersContinue({}, { steps: [{ ...step("blocked"), waitsOnPeople: ["Q-1"] }], attention: idle }), false);
  });

  it("is offered on a cancelled or failed execution, not on a done one or one that was re-run", () => {
    assert.equal(offersContinue({ status: "cancelled" }), true);
    assert.equal(offersContinue({ status: "failed" }), true);
    assert.equal(offersContinue({ status: "done" }), false);
    assert.equal(offersContinue({ status: "cancelled", startedOverAs: "FX-300" }), false);
  });
});

describe("an execution block's PBI", () => {
  it("is the execution's own, for the actions of a step's hold", () => {
    assert.equal(executionBlockOf(row({ pbiId: 7 }), agents, badge, undefined).pbiId, 7);
  });
});

describe("an execution block's waiting items", () => {
  const item: PersonItem = { id: "Q-2", kind: "question", status: "open", title: "Which plan?", pbiId: 7, flowExecutionId: null, parentId: "RT-7", updatedAt: "2026-12-10T08:00:00.000Z" };

  it("lists the items its steps wait for first, as blocking rows", () => {
    const block = executionBlockOf(row(), agents, badge, stateOf("open", { waitingFor: [item], waitingForItemId: "Q-2" }));

    assert.deepEqual(block.waitingFor.map((waiting) => [waiting.taskId, waiting.blocking, waiting.bucket]), [["Q-2", true, "you"]]);
  });

  it("lists none for an execution that is not running", () => {
    assert.deepEqual(executionBlockOf(row({ status: "done" }), agents, badge, undefined).waitingFor, []);
  });
});
