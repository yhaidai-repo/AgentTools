import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import type { ToolDefinition } from "@agenttools/runtime";
import { z } from "zod";
import { AGENT_DEFAULTS } from "../agentDefaults";
import { TOOLS_NOT_IN_SESSION } from "../agentSessions/sessionAgent";
import { createCoordinationRecordTools, PLAN_UPDATE_TOOL, RECORD_DECISION_TOOL } from "./coordinationRecordTools";
import { COORDINATOR_TOOLS_INTEGRATION } from "./coordinatorTools";

const PLANNING = AGENT_DEFAULTS.find((agent) => agent.id === "planning")!;
const DECISION = { what: "The planner plans first", why: "The cut-off is unclear.", assumption: true };
const ITEMS = [{ item: "Check the archive rule", state: "done" }, { item: "Plan the export", state: "pending" }];

interface Sent {
  url: string;
  body: { rootRunId: number | null; stepKey: string | null; outputs: { kind: string; payload: unknown }[] };
}

function grantedAs(grant: boolean): AgentDefinition {
  return { ...PLANNING, capabilities: { ...PLANNING.capabilities, integrations: { ...PLANNING.capabilities.integrations, [COORDINATOR_TOOLS_INTEGRATION]: grant } } };
}

// PowerLoom's outputs API: it keeps what each call sent and takes it, or refuses it with the given problem.
function outputsApi(refusal?: string) {
  const sent: Sent[] = [];
  const fetcher = (async (request: Request) => {
    sent.push({ url: request.url, body: await request.json() });

    return refusal
      ? Response.json({ detail: refusal }, { status: 409 })
      : Response.json({ replayed: false, results: [null], lines: [] });
  }) as unknown as typeof fetch;

  return { sent, fetcher };
}

function toolsFor(fetcher: typeof fetch): ToolDefinition<any>[] {
  return createCoordinationRecordTools(grantedAs(true), () => ({ powerloomUrl: "http://powerloom.test", runId: 7, fetcher }));
}

function toolNamed(tools: ToolDefinition<any>[], name: string): ToolDefinition<any> {
  return tools.find((tool) => tool.name === name)!;
}

function accepts(tool: ToolDefinition<any>, input: unknown): boolean {
  return z.object(tool.input).safeParse(input).success;
}

describe("the Coordinator tools that keep records", () => {
  it("exist only for an agent its Config grants them, and write nowhere before a call", () => {
    let built = 0;
    const target = () => {
      built += 1;

      return { powerloomUrl: "http://powerloom.test", runId: 7 };
    };
    const names = (grant: boolean) => createCoordinationRecordTools(grantedAs(grant), target).map((tool) => tool.name);

    assert.deepEqual([names(true), names(false)], [[RECORD_DECISION_TOOL, PLAN_UPDATE_TOOL], []]);
    assert.equal(built, 1);
  });

  it("write, never read only, are not made again when a conversation continues, and are kept out of agent sessions", () => {
    const tools = toolsFor(outputsApi().fetcher);

    assert.deepEqual(tools.map((tool) => tool.annotations), [{ readOnly: false, destructive: false }, { readOnly: false, destructive: false }]);
    assert.deepEqual(tools.map((tool) => [tool.replayOnResume, tool.restore]), [[undefined, undefined], [undefined, undefined]]);
    assert.ok([RECORD_DECISION_TOOL, PLAN_UPDATE_TOOL].every((name) => TOOLS_NOT_IN_SESSION.includes(name)));
  });

  it("send a decision at once through the run's outputs, each in a step of its own", async () => {
    const api = outputsApi();
    const decide = toolNamed(toolsFor(api.fetcher), RECORD_DECISION_TOOL);

    const first = await decide.handler(DECISION as never);
    await decide.handler(DECISION as never);

    assert.deepEqual(first, { text: "Recorded with your task." });
    assert.equal(api.sent[0].url, "http://powerloom.test/api/runs/7/outputs");
    assert.deepEqual(api.sent[0].body.outputs, [{ kind: "coordination-decision", payload: DECISION }]);
    assert.equal(api.sent[0].body.rootRunId, 7);
    assert.match(api.sent[0].body.stepKey!, /^coordination-decision:/);
    assert.notEqual(api.sent[0].body.stepKey, api.sent[1].body.stepKey);
  });

  it("send the whole checklist, which replaces the saved one, with no step to journal", async () => {
    const api = outputsApi();
    const plan = toolNamed(toolsFor(api.fetcher), PLAN_UPDATE_TOOL);

    const saved = await plan.handler({ items: ITEMS } as never);
    const cleared = await plan.handler({ items: [] } as never);

    assert.deepEqual([saved, cleared], [{ text: "Saved your task's checklist: 1 of 2 done." }, { text: "Cleared your task's checklist." }]);
    assert.deepEqual(api.sent[0].body, { rootRunId: null, stepKey: null, outputs: [{ kind: "coordination-plan", payload: { items: ITEMS } }] });
  });

  it("tell the agent a refused record was not kept, with PowerLoom's reason", async () => {
    const refusal = "The task already keeps 40 decisions, the most it may: put further ones in your result.";
    const [decide, plan] = toolsFor(outputsApi(refusal).fetcher);

    const decided = await decide.handler(DECISION as never) as { text: string; isError?: boolean };
    const planned = await plan.handler({ items: ITEMS } as never) as { text: string; isError?: boolean };

    assert.equal(decided.isError, true);
    assert.match(decided.text, /^Not recorded: .*already keeps 40 decisions/);
    assert.equal(planned.isError, true);
  });

  it("cap what a call may carry: the texts, the items and their states", () => {
    const [decide, plan] = toolsFor(outputsApi().fetcher);
    const itemsOf = (count: number) => ({ items: Array.from({ length: count }, () => ITEMS[0]) });

    assert.deepEqual(
      [accepts(decide, DECISION), accepts(decide, { ...DECISION, what: "x".repeat(301) }), accepts(decide, { ...DECISION, why: "x".repeat(601) }), accepts(decide, { ...DECISION, what: "  " })],
      [true, false, false, false],
    );
    assert.deepEqual(
      [accepts(plan, itemsOf(30)), accepts(plan, itemsOf(31)), accepts(plan, { items: [{ item: "x".repeat(201), state: "done" }] }), accepts(plan, { items: [{ item: "x", state: "later" }] })],
      [true, false, false, false],
    );
  });
});
