import assert from "node:assert/strict";
import { describe, it, mock } from "node:test";
import { MAX_RECHECK_DAYS, proposeFactAction, runAction, type ActionContext, type FactProposalInput } from "@powerloom/core";
import type { z } from "zod";
import { actionOfTool } from "../actionTool";
import { TOOLS_NOT_IN_SESSION } from "../agentSessions/sessionAgent";
import type { ItemRow } from "../models/ItemRow";
import type { RunToolSetup } from "../testing/models/RunToolSetup";
import { runToolOf } from "../testing/runToolOf";
import { runToolsOf } from "../toolset/catalog/everyTool";
import { depsOf } from "../toolset/catalog/standIns";
import { agentOf } from "../userActions/testing/grantedUserAction";

const plainTask = { id: "TT-001", kind: "test", vault: "work", pbiId: null, data: {} } as unknown as ItemRow;
const input = { project: "shop", claim: "Orders are archived after 30 days", checkedIn: "OrderArchiver.Run", recheckDays: 30 };

// Made when a tool is: the PowerLoom client takes the global fetch then, so a test mocks it first.
function toolOn(setup: RunToolSetup = {}) {
  return runToolOf(proposeFactAction, { deps: depsOf({ powerloomUrl: "http://powerloom:8080" }), ...setup });
}

function factEndpoint(status: number, body: unknown, sent: { path: string; body: unknown }[] = []) {
  mock.method(globalThis, "fetch", async (request: Request) => {
    sent.push({ path: new URL(request.url).pathname, body: await request.json() });

    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  });

  return sent;
}

describe("fact_propose in a run", () => {
  it("is every agent's tool, the action itself, and not an agent session's", async () => {
    const tool = (await runToolsOf(agentOf("better-research"), "research")).find((entry) => entry.name === "fact_propose")!;

    assert.equal(actionOfTool(tool), proposeFactAction);
    assert.equal(TOOLS_NOT_IN_SESSION.includes("fact_propose"), true);
  });

  it("takes the claim only, the vault and the context left to the run", () => {
    const tool = toolOn();

    assert.deepEqual(Object.keys(tool.input), ["project", "claim", "checkedIn", "kind", "recheckDays"]);
    assert.match(tool.description, /^Propose a fact for a project's facts register\./);
    assert.match(tool.description, /with read_doc .*vault_registers where you have it/);
    assert.deepEqual(tool.annotations, { readOnly: false });
  });

  // The question is made at once and the run keeps nothing of it: a repeat could only ask the user again.
  it("is not taken again by a continued run", () => {
    const tool = toolOn();

    assert.deepEqual([tool.replayOnResume, tool.restore], [undefined, undefined]);
  });

  it("asks in the task's vault with the task, its PBI and the run, and says nothing is recorded yet", async (test) => {
    test.after(() => mock.restoreAll());

    const sent = factEndpoint(200, { itemId: "Q-7-001", existing: false });

    const result = await toolOn().handler(input);

    assert.equal(result.text, "Proposed as Q-7-001 for the user to decide: fact, known issue, open question or reject. Nothing is recorded until they choose.");
    assert.deepEqual(sent, [{ path: "/api/vaults/work/fact-proposals", body: { ...input, context: { pbiId: 7, taskId: "TT-7-001" }, runId: 5 } }]);
  });

  it("names the task only for a task without a PBI, and sends the kind it was given", async (test) => {
    test.after(() => mock.restoreAll());

    const sent = factEndpoint(200, { itemId: "Q-001", existing: false });

    await toolOn({ task: plainTask, runId: 6 }).handler({ project: "shop", claim: "A claim", kind: "known-issue" });

    assert.deepEqual(sent[0].body, { project: "shop", claim: "A claim", kind: "known-issue", context: { taskId: "TT-001" }, runId: 6 });
  });

  it("says when the same proposal is still waiting", async (test) => {
    test.after(() => mock.restoreAll());
    factEndpoint(200, { itemId: "Q-7-001", existing: true });

    const result = await toolOn().handler(input);

    assert.equal(result.text, "A matching proposal is already waiting for the user: Q-7-001. Cite it; propose again only for a claim it doesn't cover.");
  });

  it("gives the agent PowerLoom's reason when it refuses", async (test) => {
    test.after(() => mock.restoreAll());
    factEndpoint(400, { detail: "claim is one short line (at most 300 characters) that is no heading." });

    const result = await toolOn().handler(input);

    assert.deepEqual([result.isError, result.text], [true, "Not proposed: claim is one short line (at most 300 characters) that is no heading."]);
  });

  it("refuses a claim over several lines, a period over the maximum and an unknown kind", () => {
    const shape = toolOn().input as Record<string, z.ZodType>;

    assert.equal(shape.claim.safeParse("two\nlines").success, false);
    assert.deepEqual([MAX_RECHECK_DAYS, MAX_RECHECK_DAYS + 1, 0].map((days) => shape.recheckDays.safeParse(days).success), [true, false, false]);
    assert.equal(shape.kind.safeParse("bug").success, false);
  });
});

describe("fact.propose called by a script in a run", () => {
  it("answers as in a chat: the vault it names, no run and the id alone", async () => {
    const proposed: [string, FactProposalInput][] = [];
    const powerloom = { proposeFact: async (vault: string, proposal: FactProposalInput) => (proposed.push([vault, proposal]), { ok: true, value: { itemId: "Q-1", existing: false } }) };
    const context = { powerloom, run: { runId: 5 } } as unknown as ActionContext;

    const outcome = await runAction(proposeFactAction, context, { vault: "other", project: "shop", claim: "A claim" });

    assert.deepEqual(outcome, { ok: true, value: { itemId: "Q-1", existing: false } });
    assert.deepEqual(proposed, [["other", { project: "shop", claim: "A claim" }]]);
  });
});
