import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import type { ConversationStore, PastToolCall, ToolDefinition } from "@agenttools/runtime";
import type { ActionHost, Outcome } from "@powerloom/actions";
import { findAction, type ActionContext, type UserAction } from "@powerloom/core";
import { chatSessionTools } from "../chat/chatTools";
import { CHAT_AGENT_ID } from "../chat/models/ChatPrincipal";
import { isOutsideTool } from "../outsideAccess";
import { replayDraft } from "../resume/replayDraft";
import { depsOf } from "../toolset/catalog/standIns";
import { runToolsetOf } from "../toolset/catalog/everyTool";
import { fakeRunPowerLoom } from "./testing/fakeRunPowerLoom";
import { actionOf, agentOf, granting, loadingDeps, neverStarting, storing } from "./testing/grantedUserAction";
import type { Ran } from "./testing/models/Ran";
import { scriptedApprovals } from "./testing/scriptedApprovals";

const TOOL = "custom_user-echo";
const RECORD = { project: "pos", kind: "issues", title: "Wrong total", text: "Sums twice." };
const CLOSING = { path: "pos/pos-known-issues.md", id: "KI-001", status: "resolved", decision: "Fixed on 2026-11-27." };
const WRITES = { effect: "destructive" as const, writes: ["register.add", "register.close"], reads: [] };

// A script that asks PowerLoom for one built-in and answers with what came of it.
function invoking(name: string, input: unknown) {
  return async (host: ActionHost): Promise<Outcome<unknown>> => host.invoke(name, input, { actor: "", vault: "demo", runId: "1" }, new AbortController().signal);
}

async function runTool(action: UserAction, more: Record<string, unknown> = {}, stored?: () => AgentDefinition | null) {
  const agent = granting(agentOf("planning"), "demo", action);
  const toolset = await runToolsetOf(agent, "planning", {}, loadingDeps([action], { ...storing(stored ?? (() => agent)), ...more }));
  const tools = toolset.tools("first message");

  return { toolset, tools, tool: tools.find((candidate) => candidate.name === TOOL)! };
}

function logged() {
  const rows: Record<string, any>[] = [];

  return { rows, accessLog: { record: async (row: Record<string, any>) => void rows.push(row) } };
}

describe("a write user action in an agent run", () => {
  let priorToken: string | undefined;

  beforeEach(() => {
    priorToken = process.env.POWERLOOM_SERVICE_TOKEN;
    process.env.POWERLOOM_SERVICE_TOKEN = "test-token";
  });
  afterEach(() => {
    mock.restoreAll();

    if (priorToken === undefined) {
      delete process.env.POWERLOOM_SERVICE_TOKEN;
    } else {
      process.env.POWERLOOM_SERVICE_TOKEN = priorToken;
    }
  });

  it("runs as the agent and writes through PowerLoom with the service token, naming its task", async (test) => {
    const powerloom = fakeRunPowerLoom(test);
    const ran: Ran[] = [];
    const { tool } = await runTool(actionOf("demo", WRITES, ran, invoking("register.add", RECORD)));

    const result = await tool.handler({ id: 7 });

    assert.equal(result.isError ?? false, false, result.text);
    assert.deepEqual(ran[0]!.call.context, { actor: "agent:planning", vault: "demo", runId: "1" });
    assert.deepEqual(powerloom.sent.map((request) => [request.path, request.authorization]), [["/api/vaults/demo/register-records", "Bearer test-token"]]);
    assert.deepEqual(powerloom.sent[0]!.body.context, { taskId: "T-7-001", pbiId: 7 });
  });

  it("closes a register record as the agent's own decision, not as the user's in a chat", async (test) => {
    const powerloom = fakeRunPowerLoom(test);
    const { tool } = await runTool(actionOf("demo", WRITES, [], invoking("register.close", CLOSING)));

    await tool.handler({ id: 7 });

    assert.equal(powerloom.sent[0]!.body.decidedBy, "agent:planning (RUN-1)");
  });

  it("gives each built-in a call invokes its run, actor and an idempotency key of its own", async (test) => {
    const given: ActionContext[] = [];
    const twice = async (host: ActionHost) => (await invoking("register.add", RECORD)(host), invoking("register.add", RECORD)(host));

    test.mock.method(findAction("register.add")!, "run", async (context: ActionContext) => (given.push(context), { ok: true, value: { id: "KI-001" } }));

    const { tool } = await runTool(actionOf("demo", WRITES, [], twice));

    await tool.handler({ id: 7 }, { callId: "toolu_1", progress: () => {} });
    await tool.handler({ id: 7 }, { callId: "toolu_2", progress: () => {} });

    assert.deepEqual(given.map((context) => context.idempotencyKey), ["1:toolu_1:0", "1:toolu_1:1", "1:toolu_2:0", "1:toolu_2:1"]);
    assert.deepEqual([given[0]!.actor, given[0]!.run?.runId, given[0]!.sessionVault], ["agent:planning", 1, "demo"]);
    assert.deepEqual([given[0]!.run?.agent.id, given[0]!.run?.task.id, given[0]!.run?.access.taskId], ["planning", "T-7-001", "T-7-001"]);
  });

  it("keys a call the runtime names no id for, as Codex's, with an id of its own", async (test) => {
    const keys: string[] = [];

    test.mock.method(findAction("register.add")!, "run", async (context: ActionContext) => (keys.push(context.idempotencyKey ?? ""), { ok: true, value: { id: "KI-001" } }));

    const { tool } = await runTool(actionOf("demo", WRITES, [], invoking("register.add", RECORD)));

    await tool.handler({ id: 7 });
    await tool.handler({ id: 7 });

    assert.deepEqual(keys.map((key) => /^1:[0-9a-f-]{36}:0$/.test(key)), [true, true]);
    assert.notEqual(keys[0], keys[1]);
  });

  it("still can't invoke a built-in a user action may not", async (test) => {
    const powerloom = fakeRunPowerLoom(test);
    const { tool } = await runTool(actionOf("demo", { effect: "write", writes: ["task.create"] }, [], invoking("task.create", {})));

    const result = await tool.handler({ id: 7 });

    assert.match(result.text, /can't run "task\.create"/);
    assert.deepEqual(powerloom.sent, []);
  });

  it("is refused without a process once the grant is gone or the declaration changed", async () => {
    const ran: Ran[] = [];
    const action = actionOf("demo", WRITES, ran);
    let stored: AgentDefinition | null = agentOf("planning");
    const { tool } = await runTool(action, {}, () => stored);

    const ungranted = await tool.handler({ id: 7 });

    stored = granting(agentOf("planning"), "demo", actionOf("demo", { ...WRITES, hosts: ["example.com"] }));

    const changed = await tool.handler({ id: 7 });

    assert.deepEqual([ungranted.isError, changed.isError, ran.length], [true, true, 0]);
  });

  it("isn't made again when the run is resumed", async () => {
    const ran: Ran[] = [];
    const { tools, tool } = await runTool(actionOf("demo", WRITES, ran));
    const past: PastToolCall = { callId: "toolu_1", name: TOOL, input: { id: 7 }, isError: false, output: '"echoed"' };
    const conversations: ConversationStore = { exists: async () => true, toolCalls: async () => [past], remove: async () => undefined };

    const reports = [await replayDraft(conversations, "c-1", tools, { withDrafts: true }), await replayDraft(conversations, "c-1", tools, { withDrafts: false })];

    assert.equal(tool.replayOnResume, undefined);
    assert.deepEqual(reports.map((report) => report.replayed), [{}, {}]);
    assert.deepEqual(ran, []);
  });
});

describe("the data access log of a user action's call", () => {
  const HOSTS = { hosts: ["api.example.com", "files.example.com"] };
  const NAMED = "user action user-echo 1.0.0";
  const REACHED = "api.example.com, files.example.com";

  async function callOf(tool: ToolDefinition<any>) {
    return tool.handler({ id: 7 });
  }

  const columns = (row: Record<string, any>) => [row.kind, row.resource, row.target, row.request, row.outcome, row.reason, row.bytes];

  it("names an agent run's action, hosts and outcome, and no content", async () => {
    const { rows, accessLog } = logged();
    const failing = async (): Promise<Outcome<unknown>> => ({ ok: false, error: "the host said: secret text" });
    const ok = await runTool(actionOf("demo", HOSTS), { accessLog });

    await callOf(ok.tool);

    const failed = await runTool(actionOf("demo", HOSTS, [], failing), { accessLog });

    await callOf(failed.tool);

    assert.deepEqual(rows.map((row) => [row.agentId, row.runId, row.taskId, row.tool]), [["planning", 1, "T-7-001", TOOL], ["planning", 1, "T-7-001", TOOL]]);
    assert.deepEqual(rows.map(columns), [["web", REACHED, "user-echo", NAMED, "ok", null, null], ["web", REACHED, "user-echo", NAMED, "failed", null, null]]);
    assert.equal(isOutsideTool(TOOL), true);
  });

  it("is a refusal naming no host when the script never got the call: no grant, no yes, nothing started", async (test) => {
    const { rows, accessLog } = logged();
    const powerloom = fakeRunPowerLoom(test);
    const ungranted = await runTool(actionOf("demo", HOSTS), { accessLog }, () => agentOf("planning"));
    const unapproved = await runTool(actionOf("demo", { ...HOSTS, needsPersonYes: true }), { accessLog, db: scriptedApprovals(() => []) });
    const unstarted = await runTool(neverStarting("demo", HOSTS), { accessLog });

    for (const run of [ungranted, unapproved, unstarted]) {
      await callOf(run.tool);
    }

    assert.equal(powerloom.items.length, 1);
    assert.deepEqual(rows.map(columns), Array(3).fill(["other", TOOL, "user-echo", NAMED, "refused", null, null]));
  });

  it("is the one row of a chat's call, naming the chat", async () => {
    const { rows, accessLog } = logged();
    const action = actionOf("work", HOSTS);
    const chat = granting(agentOf(CHAT_AGENT_ID), "work", action);
    const { tools } = chatSessionTools(depsOf({ ...storing(() => chat), accessLog }), chat, { vault: "work", client: "test", sessionId: "s1" }, { actor: "chat:test" } as ActionContext, [action]);

    await callOf(tools.find((candidate) => candidate.name === TOOL)!);

    assert.deepEqual(rows.map((row) => [row.agentId, row.runId, row.resource, row.request, row.outcome]), [[CHAT_AGENT_ID, null, REACHED, NAMED, "ok"]]);
  });

  it("holds no input for a call of an action without outside hosts either", async () => {
    const { rows, accessLog } = logged();
    const { tool } = await runTool(actionOf("demo"), { accessLog });

    await callOf(tool);

    assert.deepEqual(rows.map(columns), [["other", TOOL, "user-echo", NAMED, "ok", null, null]]);
  });
});
