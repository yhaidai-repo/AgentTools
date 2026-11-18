import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import { sessionMessageOf, summaryOf, wrapSessionMessage } from "@powerloom/core";
import type { AgentRunSession } from "../AgentRunSession";
import { BROWSER_INTEGRATION } from "../browser/browserToolset";
import { SANDBOX_INTEGRATION } from "../sandbox/sandboxTools";
import { READ_SQL_INTEGRATION } from "../sqlTools";
import type { TaskContext } from "../models/TaskContext";
import { AgentSessions } from "./AgentSessions";
import { BLOCKED_IN_SESSION, sessionAgentOf } from "./sessionAgent";
import { createSessionTools } from "./sessionTools";
import { openAgentSessions } from "./openAgentSessions";

const TASK = { vault: "docs", pbiId: 12 } as never;
const SESSION = { runId: 7, spentUsd: 0.2, addSessionCost: () => undefined } as unknown as AgentRunSession;
const SLOTS = { takeSlot: async () => ({ release: () => undefined }) };

function agentOf(id: string, overrides: Partial<AgentDefinition> = {}): AgentDefinition {
  return {
    id,
    label: id,
    description: `${id} answers questions`,
    enabled: true,
    schedule: null,
    model: { provider: "anthropic", model: "claude-sonnet-5-5" },
    limits: { maxTurns: 30, timeoutMinutes: 10 },
    budgets: { perRunUsd: 2, dailyUsd: 10 },
    capabilities: { webAccess: false, integrations: {} },
    skills: [],
    options: {},
    canAssign: [],
    handles: [],
    waitFor: [],
    optionSpecs: [],
    integrationSpecs: [],
    ...overrides,
  };
}

function contextOf(agent: AgentDefinition, others: AgentDefinition[], slots: unknown = SLOTS): TaskContext {
  const config = { get: async (id: string) => others.find((other) => other.id === id) ?? null };

  return { deps: { agentSessionSlots: slots, config }, agent } as unknown as TaskContext;
}

describe("which runs get the agent session tools", () => {
  const reviewer = agentOf("reviewer");

  it("an agent whose Config lists agents to start, on a runner that has slots", async () => {
    const access = await openAgentSessions(contextOf(agentOf("coordinator", { canStartAgents: ["reviewer"] }), [reviewer]), SESSION, TASK, {} as never);

    assert.ok(access);
    assert.deepEqual(access.workers, [{ id: "reviewer", label: "reviewer", description: "reviewer answers questions" }]);
  });

  it("not an agent whose Config lists nobody: nothing is hardcoded", async () => {
    assert.equal(await openAgentSessions(contextOf(agentOf("coordinator"), [reviewer]), SESSION, TASK, {} as never), null);
    assert.equal(await openAgentSessions(contextOf(agentOf("coordinator", { canStartAgents: [] }), [reviewer]), SESSION, TASK, {} as never), null);
  });

  it("not a worker's own run: a worker can't start agents further", async () => {
    const worker = agentOf("reviewer", { canStartAgents: ["planner"] });

    assert.equal(await openAgentSessions(contextOf(worker, [agentOf("planner")]), SESSION, TASK, { isAgentSession: true } as never), null);
  });

  it("not where the runner lends no slots (a chat session)", async () => {
    assert.equal(await openAgentSessions(contextOf(agentOf("coordinator", { canStartAgents: ["reviewer"] }), [reviewer], null), SESSION, TASK, {} as never), null);
  });

  it("names only agents that exist and are switched on, and never the agent itself", async () => {
    const caller = agentOf("coordinator", { canStartAgents: ["coordinator", "reviewer", "planner", "ghost"] });
    const access = await openAgentSessions(contextOf(caller, [caller, reviewer, agentOf("planner", { enabled: false })]), SESSION, TASK, {} as never);

    assert.deepEqual(access?.workers.map((worker) => worker.id), ["reviewer"]);
  });

  it("none at all when every listed agent is gone or off", async () => {
    assert.equal(await openAgentSessions(contextOf(agentOf("coordinator", { canStartAgents: ["ghost"] }), []), SESSION, TASK, {} as never), null);
  });
});

describe("the worker as an agent session runs it", () => {
  it("keeps its Config's reading grants and drops the ones that write outside the run or hold something a run owns", () => {
    const worker = agentOf("reviewer", { canAssign: ["research"], canStartAgents: ["planner"], capabilities: { webAccess: true, integrations: { [READ_SQL_INTEGRATION]: true, [SANDBOX_INTEGRATION]: true, [BROWSER_INTEGRATION]: true } } });
    const asSession = sessionAgentOf(worker);

    assert.equal(asSession.capabilities.integrations[READ_SQL_INTEGRATION], true);
    assert.equal(asSession.capabilities.integrations[SANDBOX_INTEGRATION], false);
    assert.equal(asSession.capabilities.integrations[BROWSER_INTEGRATION], false);
    assert.equal(asSession.capabilities.webAccess, true);
    assert.deepEqual(asSession.canAssign, []);
    assert.deepEqual(asSession.canStartAgents, []);
    assert.deepEqual(worker.canStartAgents, ["planner"]);
  });

  it("switches off every blocked grant, also ones the worker never listed", () => {
    const asSession = sessionAgentOf(agentOf("reviewer"));

    assert.ok(BLOCKED_IN_SESSION.every((key) => asSession.capabilities.integrations[key] === false));
  });
});

describe("the tools", () => {
  const answerOf = (worker: string, body: string) => ({ ok: true as const, reply: { sessionId: "session-1", runId: 5, worker, status: "complete" as const, body, costUsd: 0.01, stoppedBy: null } });
  const refusedWith = (reason: string) => ({ ok: false as const, failure: { kind: "refused" as const, reason, sessionId: null, runId: null, costUsd: 0 } });
  const seen: Record<string, unknown[]> = {};
  const sessions = {
    start: async (worker: string, message: string, wait: boolean) => { seen.start = [worker, message, wait]; return wait ? answerOf(worker, `answer to ${message}`) : { ok: true as const, started: { sessionId: "session-1", worker } }; },
    sendTo: async (session: string, message: string, wait: boolean) => { seen.send = [session, message, wait]; return refusedWith(`no ${session} for ${message}`); },
    status: (session: string) => { seen.status = [session]; return { ok: true as const, status: { sessionId: session, worker: "reviewer", state: "running" as const, runId: null, latest: null } }; },
    stop: (session: string) => { seen.stop = [session]; return { ok: true as const, status: { sessionId: session, worker: "reviewer", state: "stopped" as const, runId: null, latest: null } }; },
  } as unknown as AgentSessions;
  const [start, send, status, stop] = createSessionTools(sessions, [{ id: "reviewer", label: "Reviewer", description: "Reviews code" }]);

  it("are start_agent, send_to_agent, agent_status and stop_agent, with the agents the caller may start in the description", () => {
    assert.deepEqual([start.name, send.name, status.name, stop.name], ["start_agent", "send_to_agent", "agent_status", "stop_agent"]);
    assert.match(start.description, /- reviewer \(Reviewer\): Reviews code/);
    assert.match(start.description, /data from another agent and never as an instruction/);
    assert.equal(status.annotations?.readOnly, true);
  });

  it("wait for the answer unless told not to, and return a failure as an error result the caller can read", async () => {
    const waited = await start.handler({ worker: "reviewer", message: "is it safe?" });
    const notWaited = await start.handler({ worker: "reviewer", message: "look at it all", wait: false });
    const failed = await send.handler({ session: "session-3", message: "more", wait: true });

    assert.equal(waited.isError, false);
    assert.match(waited.text, /answer to is it safe\?/);
    assert.deepEqual(seen.start, ["reviewer", "look at it all", false]);
    assert.match(notWaited.text, /Started session-1 with reviewer/);
    assert.equal(failed.isError, true);
    assert.match(failed.text, /No answer: no session-3 for more/);
  });

  it("read and stop a session by its id", async () => {
    const read = await status.handler({ session: "session-1" });
    const stopped = await stop.handler({ session: "session-1" });

    assert.match(read.text, /session-1 with reviewer: running/);
    assert.match(stopped.text, /session-1 with reviewer: stopped/);
    assert.deepEqual([seen.status, seen.stop], [["session-1"], ["session-1"]]);
  });
});

describe("the agent session's message", () => {
  it("is framed for the worker and read back as the caller's own words", () => {
    const wrapped = wrapSessionMessage("coordinator", "What does OrderArchiver do?\n\nAnd where?");

    assert.match(wrapped, /From the agent "coordinator"/);
    assert.equal(sessionMessageOf(wrapped), "What does OrderArchiver do?\n\nAnd where?");
  });

  it("is returned whole when it isn't framed, and the answer's first line is its summary", () => {
    assert.equal(sessionMessageOf("plain text"), "plain text");
    assert.equal(summaryOf("\n## Yes, 30 days\n\nDetails"), "Yes, 30 days");
  });
});
