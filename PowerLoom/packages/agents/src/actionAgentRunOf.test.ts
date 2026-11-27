import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { findAction, type ActionContext } from "@powerloom/core";
import { actionAgentRunOf } from "./actionAgentRunOf";
import type { AgentRunSession } from "./AgentRunSession";
import { ReadLog } from "./evidence/ReadLog";
import type { ItemRow } from "./models/ItemRow";
import type { TaskContext } from "./models/TaskContext";
import { runToolsOf } from "./toolset/catalog/everyTool";
import { depsOf } from "./toolset/catalog/standIns";
import { agentOf } from "./userActions/testing/grantedUserAction";

const TASK = { id: "T-7-001", pbiId: 7, vault: "demo" } as ItemRow;

function runPart(log = new ReadLog("first message")) {
  const deps = depsOf({ outside: { log: {}, requests: {} } });
  const agent = agentOf("planning");
  const session = { runId: 9, commitRootRunId: 4 } as AgentRunSession;

  return { deps, agent, run: actionAgentRunOf({ deps, agent } as TaskContext, session, TASK, log, { repos: [] }) };
}

describe("the run part of an action's context", () => {
  it("names the agent, the task and the run, and who reads for the access log", () => {
    const { deps, agent, run } = runPart();

    assert.deepEqual([run.agent, run.task, run.runId, run.rootRunId], [agent, TASK, 9, 4]);
    assert.deepEqual(run.access, { vault: "demo", agentId: "planning", runId: 9, owner: "powerloom-run-9", taskId: "T-7-001", pbiId: 7 });
    assert.equal(run.outside, deps.outside);
  });

  it("journals a step under the run whose commit this run continues", () => {
    assert.deepEqual(runPart().run.stepOf("report-bug:abc"), { rootRunId: 4, stepKey: "report-bug:abc" });
  });

  it("checks cited evidence against what the run has read, also what it reads later", () => {
    const log = new ReadLog("first message");
    const { run } = runPart(log);
    const cited = [{ source: "S1", ref: "orders.cs", note: "keeps them 30 days" }];

    const [before] = run.reads.evidenceProblems(cited);

    log.add("OrderArchiver keeps 30 days");

    assert.match(before!, /S1, which this run never read/);
    assert.deepEqual(run.reads.evidenceProblems(cited), []);
  });
});

describe("a built-in action offered to a run", () => {
  it("gets the run part from the toolset", async (test) => {
    const given: ActionContext[] = [];

    test.mock.method(findAction("ref.read")!, "run", async (context: ActionContext) => (given.push(context), { ok: true, value: { text: "read" } }));
    test.mock.method(findAction("pbi.read")!, "run", async (context: ActionContext) => (given.push(context), { ok: true, value: { text: "read" } }));

    const tools = await runToolsOf(agentOf("planning"), "planning");

    for (const name of ["ref_read", "pbi_read"]) {
      await tools.find((tool) => tool.name === name)!.handler({ ref: "PBI-7" });
    }

    assert.deepEqual(given.map((context) => [context.run?.runId, context.run?.rootRunId, context.run?.agent.id, context.run?.task.id]), [[1, 1, "planning", "T-7-001"], [1, 1, "planning", "T-7-001"]]);
  });
});
