import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { coordinatorContext, flowTaskOf, nodeOf, orchestratedDb } from "./fakeOrchestratedFlow";
import { openFlowWorkers } from "./openFlowWorkers";

function definitionWith(...workers: ReturnType<typeof nodeOf>[]) {
  return { kind: "orchestrated", approval: "auto", nodes: [nodeOf("lead", "coordinator", true), ...workers], edges: workers.map((worker, index) => ({ id: `e${index}`, from: "lead", to: worker.id, kind: "optional" })) };
}

async function workersOf(definition: unknown) {
  return (await openFlowWorkers(coordinatorContext(orchestratedDb(definition)), flowTaskOf(), 7))!;
}

describe("the agent a Coordinator calls for a kind of task", () => {
  it("is the agent of the flow's node of that kind, so the review's fix task is never for any agent", async () => {
    const fixNode = { ...nodeOf("fix", "fixer"), kind: "fix" };
    const flow = await workersOf(definitionWith(nodeOf("plan", "planner"), fixNode));

    assert.equal(flow.workerAgentFor("fix"), "fixer");
  });

  it("is null when no node of the flow takes that kind", async () => {
    const flow = await workersOf(definitionWith(nodeOf("plan", "planner")));

    assert.equal(flow.workerAgentFor("fix"), null);
  });
});
