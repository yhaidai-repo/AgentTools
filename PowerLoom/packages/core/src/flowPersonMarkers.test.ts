import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { withPersonItemsShown } from "./flowPersonMarkers";
import { flowStepsOf, type FlowTaskRow } from "./flowSteps";
import type { FlowDefinition } from "./models/FlowDefinition";
import type { PersonItem } from "./models/PersonItem";

// develop → review (required); review → develop (optional, goes another round); review → docs (optional).
const definition: FlowDefinition = {
  nodes: [
    { id: "develop", type: "agent", agent: "dev", kind: "develop", title: "Develop", position: { x: 1, y: 0 } },
    { id: "review", type: "agent", agent: "rev", kind: "review", title: "Review", position: { x: 2, y: 0 } },
    { id: "docs", type: "agent", agent: "writer", kind: "docs", title: "Docs", position: { x: 3, y: 0 } },
  ],
  edges: [
    { id: "e1", from: "develop", to: "review", kind: "required" },
    { id: "e2", from: "review", to: "develop", kind: "optional" },
    { id: "e3", from: "review", to: "docs", kind: "optional" },
  ],
  loops: [{ closingEdge: "e2" }],
};

function stepTask(id: string, nodeId: string, status: FlowTaskRow["status"], options: Partial<FlowTaskRow> = {}, round?: number): FlowTaskRow {
  const key = round === undefined || round === 1 ? `FX-1:${nodeId}` : `FX-1:${nodeId}:r${round}`;

  return { id, kind: nodeId, status, assignee: "agent:someone", parentId: null, data: { flowNodeId: nodeId, key, ...(round === undefined ? {} : { flowRound: round }) }, runs: 1, lastRunId: 1, ...options };
}

function personItem(id: string, parentId: string | null): PersonItem {
  return { id, kind: "human", status: "open", title: `Do ${id}`, pbiId: 1, flowExecutionId: "FX-1", parentId };
}

function personTask(item: PersonItem): FlowTaskRow {
  return { id: item.id, kind: item.kind, status: "open", assignee: "human", parentId: item.parentId, data: {}, runs: 0, lastRunId: null, person: item };
}

function shownOf(tasks: FlowTaskRow[], waitingFor: PersonItem[]): [string, string[] | undefined][] {
  const steps = flowStepsOf("FX-1", "running", definition, tasks);

  return withPersonItemsShown("FX-1", steps, tasks, waitingFor).map((step) => [step.nodeId, step.personItemsShown]);
}

describe("withPersonItemsShown", () => {
  // FX-235 (2026-12-07): the implementation step was done when the human task it asked was still open.
  it("shows an item on the done step whose task asked it", () => {
    const asked = personItem("HT-1-002", "T-1");
    const tasks = [stepTask("T-1", "develop", "done"), personTask(asked)];

    assert.deepEqual(shownOf(tasks, [asked]), [["develop", ["HT-1-002"]], ["review", undefined], ["docs", undefined]]);
  });

  it("shows an item a sub-task of a step asked on that step, through the parent chain", () => {
    const asked = personItem("HT-1-003", "XT-1-002");
    const sub = { ...stepTask("XT-1-002", "other", "done"), data: {}, parentId: "T-2" };
    const tasks = [stepTask("T-1", "develop", "done"), stepTask("T-2", "review", "done"), sub, personTask(asked)];

    assert.deepEqual(shownOf(tasks, [asked]).filter(([, shown]) => shown), [["review", ["HT-1-003"]]]);
  });

  it("shows an item a round-1 task of a loop node asked on that node, though the step shows round 2", () => {
    const asked = personItem("HT-1-004", "T-1");
    const tasks = [stepTask("T-1", "develop", "done", {}, 1), stepTask("T-2", "review", "done", {}, 1), stepTask("T-3", "develop", "open", {}, 2), personTask(asked)];

    assert.deepEqual(shownOf(tasks, [asked]).filter(([, shown]) => shown), [["develop", ["HT-1-004"]]]);
  });

  it("shows an item no step asked on the step that waits for it", () => {
    const waited = personItem("Q-1-005", null);
    const tasks = [stepTask("T-1", "develop", "done"), stepTask("T-2", "review", "blocked", { waitsOnPeople: [waited] })];

    assert.deepEqual(shownOf(tasks, [waited]).filter(([, shown]) => shown), [["review", ["Q-1-005"]]]);
  });

  // FX-289 (2026-12-07): the Coordinator's dependsOn also held the worker's question, so it was drawn on the Coordinator too.
  it("shows an item the worker asked on the worker only, though the waiting step's dependsOn still holds it", () => {
    const asked = personItem("Q-1-027", "T-1");
    const tasks = [stepTask("T-1", "develop", "open"), stepTask("T-2", "review", "open", { waitsOnPeople: [asked], openDependencies: ["T-1", "Q-1-027"] }), personTask(asked)];

    assert.deepEqual(shownOf(tasks, [asked]).filter(([, shown]) => shown), [["develop", ["Q-1-027"]]]);
  });

  it("shows an item nobody asked and no step waits for on no step", () => {
    const loose = personItem("Q-1-006", "XT-9-001");

    assert.deepEqual(shownOf([stepTask("T-1", "develop", "done")], [loose]).filter(([, shown]) => shown), []);
  });

  it("lists the items of one step in the order given", () => {
    const first = personItem("HT-1-008", "T-1");
    const second = personItem("HT-1-007", "T-1");
    const tasks = [stepTask("T-1", "develop", "done"), personTask(first), personTask(second)];

    assert.deepEqual(shownOf(tasks, [first, second])[0], ["develop", ["HT-1-008", "HT-1-007"]]);
  });

  it("ends the walk on a parent cycle in bad data", () => {
    const asked = personItem("HT-1-009", "XT-1-010");
    const cycle = [{ ...stepTask("XT-1-010", "other", "done"), data: {}, parentId: "XT-1-011" }, { ...stepTask("XT-1-011", "other", "done"), data: {}, parentId: "XT-1-010" }];
    const tasks = [stepTask("T-1", "develop", "done"), ...cycle, personTask(asked)];

    assert.deepEqual(shownOf(tasks, [asked]).filter(([, shown]) => shown), []);
  });
});
