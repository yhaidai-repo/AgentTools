import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AGENT_DEFAULTS } from "../agentDefaults";
import type { AgentRunSession } from "../AgentRunSession";
import { agentOf, approvalRow, coordinatorContext, flowTaskOf, orchestrated, orchestratedDb } from "../flowWorkers/fakeOrchestratedFlow";
import { fakeOutputsApi } from "../flowWorkers/fakeOutputsApi";
import type { FlowWorkerRule } from "../flowWorkers/models/FlowWorkerRule";
import { openFlowWorkers } from "../flowWorkers/openFlowWorkers";
import { AgentSessions } from "./AgentSessions";
import { openAgentSessions } from "./openAgentSessions";
import { sessionText } from "./sessionText";
import type { SessionCaller } from "./models/SessionCaller";
import type { SessionOutcome } from "./models/SessionOutcome";

const SESSION = { runId: 7, spentUsd: 0 } as unknown as AgentRunSession;
const SLOTS = { takeSlot: async () => ({ release: () => undefined }) };
const ONE_EDGE = [{ to: "review" }];
const TWO_EDGES = [{ to: "review" }, { to: "review" }];
// Edges as earlier versions saved them, with a call limit and a mode: neither is read.
const SAVED_EDGES = [{ to: "review", maxCalls: 1, mode: "live" }, { to: "plan", maxCalls: 1, mode: "task" }];

function callerWith(overrides: Partial<SessionCaller>): SessionCaller {
  return { agent: agentOf("coordinator", { canStartAgents: ["planner"], options: { maxAgentSessionsPerRun: 20 } }), runId: 7, remainingBudgetUsd: () => 1, addSpend: () => undefined, ...overrides };
}

function sessionsOf(caller: SessionCaller, sent: string[] = [], slots: { takeSlot: () => Promise<unknown> } = SLOTS) {
  const runner = {
    run: async (request: { message: string }) => {
      sent.push(request.message);

      return { started: true as const, runId: 101, outcome: "success", error: null, costUsd: 0.01, reply: { status: "complete", body: "ok", data: null, evidence: [], waitingFor: [] }, conversationId: "c-1" };
    },
  };

  return new AgentSessions(caller, async (id) => agentOf(id), runner as never, slots as never);
}

function sessionsWith(flowRules: FlowWorkerRule[], freeSlot = true) {
  return sessionsOf(callerWith({ flowRules }), [], freeSlot ? SLOTS : { takeSlot: async () => null });
}

// A run of the Coordinator's flow task as the toolset opens it: the flow's workers, then sessions bound by them.
async function flowRun(edges: Record<string, unknown>[], approval: "ask" | "auto", approvals: Record<string, unknown>[] = [], overrides: Partial<SessionCaller> = {}) {
  const context = coordinatorContext(orchestratedDb(orchestrated(edges, approval), approvals));
  const flow = (await openFlowWorkers(context, flowTaskOf(), SESSION.runId))!;
  const sent: string[] = [];
  const sessions = sessionsOf(callerWith({ flowRules: flow.sessionRules, askApproval: (workerId, message) => flow.askToCall(workerId, message), ...overrides }), sent);

  return { flow, sent, sessions };
}

function failureOf(outcome: SessionOutcome) {
  assert.ok(!outcome.ok);

  return outcome.failure;
}

async function rulesOf(definition: unknown, nodeId = "lead", approvals: Record<string, unknown>[] = []) {
  const flow = await openFlowWorkers(coordinatorContext(orchestratedDb(definition, approvals)), flowTaskOf(nodeId), 7);

  return flow?.sessionRules ?? null;
}

describe("the session rules of a flow run", () => {
  it("leaves a run outside a flow, and one in a fixed flow, to the Config", async () => {
    const outside = { flowExecutionId: null, data: null } as never;
    const fixed = { nodes: [{ id: "lead", type: "agent", agent: "coordinator", kind: "coordination", title: "lead", position: { x: 0, y: 0 } }], edges: [] };

    assert.equal(await openFlowWorkers(coordinatorContext(orchestratedDb(null)), outside, 7), null);
    assert.equal(await rulesOf(fixed), null);
  });

  it("gives the entry of an Auto flow one live session rule per worker of its edges, whatever call settings they were saved with", async () => {
    const rules = await rulesOf(orchestrated([...SAVED_EDGES, { to: "review" }]));

    assert.deepEqual(rules, [{ workerId: "reviewer", refusal: null }, { workerId: "planner", refusal: null }]);
  });

  it("needs the user's approval for every worker of an Ask flow", async () => {
    const rules = await rulesOf(orchestrated(TWO_EDGES, "ask"));

    assert.deepEqual(rules, [{ workerId: "reviewer", refusal: null, needsApproval: true }]);
  });

  it("asks nothing in an Auto flow, whatever approval an edge was saved with or an earlier question says", async () => {
    const saved = orchestrated([{ to: "review", approval: "ask" }]);

    for (const approvals of [[], [approvalRow("reviewer", "open")], [approvalRow("reviewer", "answered", "Reject")]]) {
      assert.deepEqual(await rulesOf(saved, "lead", approvals), [{ workerId: "reviewer", refusal: null }]);
    }
  });

  it("allows a worker of an Ask flow once the user approved, and not when they rejected or have not answered", async () => {
    const definition = orchestrated(TWO_EDGES, "ask");

    const approved = await rulesOf(definition, "lead", [approvalRow("reviewer", "answered", "Approve")]);
    const rejected = await rulesOf(definition, "lead", [approvalRow("reviewer", "answered", "Reject")]);
    const waiting = await rulesOf(definition, "lead", [approvalRow("reviewer", "open")]);

    assert.deepEqual(approved, [{ workerId: "reviewer", refusal: null }]);
    assert.match(rejected![0].refusal!, /did not approve it for this flow run \(Q-12-reviewer\)/);
    assert.match(waiting![0].refusal!, /asked in Q-12-reviewer/);
    assert.equal(waiting![0].isAwaitingAnswer, true);
  });

  it("gives a worker's own run, and a flow task whose execution can't be read, nobody to message", async () => {
    assert.deepEqual(await rulesOf(orchestrated([{ to: "review" }]), "review"), []);
    assert.deepEqual(await rulesOf(null), []);
  });
});

describe("agent sessions in an orchestrated flow", () => {
  it("refuses an agent no edge leads to, though the Config lists it", async () => {
    const sessions = sessionsWith([{ workerId: "reviewer", refusal: null }]);

    const failure = failureOf(await sessions.start("planner", "Plan it", true));

    assert.equal(failure.kind, "refused");
    assert.match(failure.reason, /this flow's edges allow: reviewer/);
  });

  it("lets the entry message one worker more than 5 times, up to its own run limit alone", async () => {
    const { options } = AGENT_DEFAULTS.find((agent) => agent.id === "coordinator")!;
    const coordinator = agentOf("coordinator", { options });
    const { sent, sessions } = await flowRun(SAVED_EDGES, "auto", [], { agent: coordinator });

    assert.ok((await sessions.start("reviewer", "Message 1", true)).ok);

    for (let number = 2; number <= Number(options.maxAgentSessionsPerRun); number++) {
      assert.ok((await sessions.sendTo("session-1", `Message ${number}`, true)).ok);
    }

    const past = failureOf(await sessions.sendTo("session-1", "One more", true));

    assert.ok(sent.length > 5);
    assert.equal(past.kind, "limit");
    assert.match(past.reason, /most messages to agents a run may \(10\)/);
  });

  it("opens a live session with a worker whose edge was saved for tasks", async () => {
    const { sent, sessions } = await flowRun(SAVED_EDGES, "auto");

    assert.ok((await sessions.start("planner", "Which cut-off?", true)).ok);
    assert.deepEqual(sent, ["Which cut-off?"]);
  });

  it("does not count a message that never started", async () => {
    const caller = callerWith({ agent: agentOf("coordinator", { options: { maxAgentSessionsPerRun: 1 } }), flowRules: [{ workerId: "reviewer", refusal: null }] });
    const sessions = sessionsOf(caller, [], { takeSlot: async () => null });

    assert.equal(failureOf(await sessions.start("reviewer", "One", true)).kind, "no-slot");
    assert.equal(failureOf(await sessions.start("reviewer", "Again", true)).kind, "no-slot");
  });

  it("asks the user once about an asking worker, sends nothing and leaves the task waiting on the question", async (test) => {
    const written = fakeOutputsApi(test);
    const { flow, sent, sessions } = await flowRun(ONE_EDGE, "ask");

    const together = await Promise.all([sessions.start("reviewer", "Review the plan", true), sessions.start("reviewer", "Again", true)]);
    const later = await sessions.start("reviewer", "Once more", false);

    for (const outcome of [...together, later]) {
      assert.equal(failureOf(outcome).kind, "approval");
      assert.match(failureOf(outcome).reason, /asked in Q-12-001/);
    }

    assert.match(sessionText(later).text, /Finish what doesn't depend on it/);
    assert.equal(written.length, 1);
    assert.match(written[0].outputs[0].payload.items[0].data.handoffContext, /Review the plan/);
    assert.deepEqual(sent, []);
    assert.deepEqual(flow.approvalWaits(), ["Q-12-001"]);
  });

  it("says nobody was asked when the flow execution was cancelled", async (test) => {
    fakeOutputsApi(test, true);
    const { flow, sessions } = await flowRun(ONE_EDGE, "ask");

    const failure = failureOf(await sessions.start("reviewer", "Review the plan", true));

    assert.match(failure.reason, /cancelled, so nobody was asked/);
    assert.deepEqual(flow.approvalWaits(), []);
  });

  it("sends in a later run once the user approved, as often as needed, without asking again", async (test) => {
    const written = fakeOutputsApi(test);
    const { flow, sent, sessions } = await flowRun(ONE_EDGE, "ask", [approvalRow("reviewer", "answered", "Approve")]);

    assert.ok((await sessions.start("reviewer", "One", true)).ok);
    assert.ok((await sessions.sendTo("session-1", "Two", true)).ok);
    assert.ok((await sessions.start("reviewer", "Three", true)).ok);

    assert.deepEqual(sent, ["One", "Two", "Three"]);
    assert.deepEqual([written.length, flow.approvalWaits()], [0, []]);
  });

  it("refuses a rejected or dismissed worker, saying so, and asks nothing more", async (test) => {
    const written = fakeOutputsApi(test);

    for (const answer of [approvalRow("reviewer", "answered", "Reject"), approvalRow("reviewer", "dismissed")]) {
      const { flow, sessions } = await flowRun(ONE_EDGE, "ask", [answer]);

      const failure = failureOf(await sessions.start("reviewer", "Please", true));

      assert.equal(failure.kind, "refused");
      assert.match(failure.reason, /the user did not approve it/);
      assert.deepEqual(flow.approvalWaits(), []);
    }

    assert.equal(written.length, 0);
  });

  it("waits on the question still open from an earlier run instead of asking again", async (test) => {
    const written = fakeOutputsApi(test);
    const { flow, sessions } = await flowRun(ONE_EDGE, "ask", [approvalRow("reviewer", "open")]);

    const failure = failureOf(await sessions.start("reviewer", "Please", true));

    assert.equal(failure.kind, "approval");
    assert.deepEqual([written.length, flow.approvalWaits()], [0, ["Q-12-reviewer"]]);
  });

  it("asks nobody while the run is being stopped", async () => {
    const asked: string[] = [];
    const stop = new AbortController();
    const askApproval = async (workerId: string) => (asked.push(workerId), "asked");
    const sessions = sessionsOf(callerWith({ flowRules: [{ workerId: "reviewer", refusal: null, needsApproval: true }], askApproval, stop: stop.signal }));

    stop.abort();

    assert.match(failureOf(await sessions.start("reviewer", "Please", true)).reason, /being stopped/);
    assert.deepEqual(asked, []);
  });
});

describe("agent sessions in an Auto flow", () => {
  it("send at once and ask nobody", async (test) => {
    const written = fakeOutputsApi(test);
    const { flow, sent, sessions } = await flowRun([{ to: "review", approval: "ask" }], "auto");

    assert.ok((await sessions.start("reviewer", "One", true)).ok);
    assert.ok((await sessions.sendTo("session-1", "Two", true)).ok);

    assert.deepEqual([sent, written.length, flow.approvalWaits()], [["One", "Two"], 0, []]);
  });
});

describe("openAgentSessions in an orchestrated flow", () => {
  async function workersOf(edges: Record<string, unknown>[], approval: "ask" | "auto") {
    const context = coordinatorContext(orchestratedDb(orchestrated(edges, approval)));
    const flow = await openFlowWorkers(context, flowTaskOf(), SESSION.runId);
    const access = await openAgentSessions(context, SESSION, flowTaskOf(), {} as never, flow);

    return access?.workers.map((worker) => [worker.id, worker.description]);
  }

  it("offers every worker of the edges to an agent whose Config lists none, with no limit of its own", async () => {
    assert.deepEqual(await workersOf(SAVED_EDGES, "auto"), [["reviewer", "reviewer answers questions"], ["planner", "planner answers questions"]]);
  });

  it("says which worker the user approves first", async () => {
    assert.deepEqual(await workersOf(ONE_EDGE, "ask"), [["reviewer", "reviewer answers questions The user approves it first: your first start_agent asks them and sends nothing."]]);
  });
});
