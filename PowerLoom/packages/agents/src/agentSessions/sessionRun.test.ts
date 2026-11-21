import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import type { AgentEvent } from "@agenttools/runtime";
import { JsonlUsageStore, PriceBook, SubSessionSpend } from "@agenttools/usage";
import { AgentRunSession } from "../AgentRunSession";
import type { AgentRunInfo } from "../models/AgentRunInfo";
import type { AgentRunInput } from "../models/AgentRunInput";
import { depsOf } from "../limits/fakes";
import { sessionPlan } from "./sessionPlan";
import type { SessionLink } from "./models/SessionLink";

const PREVIOUS = { id: 41, stage: "reviewer", conversationId: "conv-earlier", continuesRunId: null, outcome: "success" };

function infoOf(agentSession: SessionLink): AgentRunInfo {
  return { stage: "reviewer", pbiId: null, labels: { agent: "reviewer" }, model: { provider: "anthropic", model: "claude-sonnet-5-5" }, promptVersion: "v1", agentSession };
}

// A drizzle stand-in: a select answers with `previous`, every inserted run row is kept, an update does nothing.
function dbWith(previous: Record<string, unknown> | null) {
  const inserted: Record<string, unknown>[] = [];
  const db = {
    select: () => ({ from: () => ({ where: async () => (previous ? [previous] : []) }) }),
    insert: () => ({ values: (values: Record<string, unknown>) => { inserted.push(values); return { returning: async () => [{ id: 55 }] }; } }),
    update: () => ({ set: () => ({ where: async () => undefined }) }),
  };

  return { db, inserted };
}

function runtimes(conversations: unknown) {
  return { get: () => ({ conversations }) };
}

const KEPT = { exists: async () => true, toolCalls: async () => [], remove: async () => undefined };

const LIVE_MODEL = "claude-opus-5-5";
const LIVE_INFO: AgentRunInfo = { stage: "coordinator", pbiId: null, labels: { agent: "coordinator" }, model: { provider: "anthropic", model: LIVE_MODEL }, promptVersion: "v1" };
const LIVE_EVENTS: AgentEvent[] = [
  { type: "usage", model: LIVE_MODEL, inputTokens: 1000, outputTokens: 500, cacheReadTokens: 0, cacheWriteTokens: 0, runId: "55", seq: 1, at: new Date() },
  { type: "session_progress", sessionId: "toolu_worker", totalTokens: 300_000, toolUses: 100, durationMs: 1000, lastToolName: "Bash", model: LIVE_MODEL, runId: "55", seq: 2, at: new Date() },
  { type: "result", reason: "success", turns: 1, durationMs: 1000, providerCostUsd: null, message: null, runId: "55", seq: 3, at: new Date() },
];

// A runtime that keeps no conversations and plays `events` as its agent's run.
function playing(events: AgentEvent[]) {
  const runtime = {
    conversations: null,
    reportsSubscriptionInRuns: true,
    async *run() {
      yield* events;
    },
  };

  return { get: () => runtime };
}

function inputObserving(observe: (event: AgentEvent) => void): AgentRunInput {
  return { capabilities: {}, systemPrompt: "", firstMessage: "Coordinate the work.", tools: [], limits: { maxTurns: 10, timeoutMs: 60_000 }, perRunBudgetUsd: 30, observe, hasRequiredOutput: () => true };
}

it("an agent session's conversation is its own new id, and a later message continues the earlier turn's", async () => {
  const { db } = dbWith(PREVIOUS);
  const deps = depsOf({ db, runtimes: runtimes(KEPT) });
  const fresh = await sessionPlan(deps, infoOf({ parentRunId: 7, continues: null }), { parentRunId: 7, continues: null });
  const follow = await sessionPlan(deps, infoOf({ parentRunId: 7, continues: { runId: 41, conversationId: "conv-earlier" } }), { parentRunId: 7, continues: { runId: 41, conversationId: "conv-earlier" } });

  assert.ok(fresh.id);
  assert.equal(fresh.continues, null);
  assert.ok(follow.id);
  assert.notEqual(follow.id, "conv-earlier");
  assert.equal(follow.continues?.id, 41);
  assert.equal(follow.continues?.conversationId, "conv-earlier");
});

it("a runtime that keeps no conversations gives an agent session none, so there is nothing to continue", async () => {
  const deps = depsOf({ db: dbWith(PREVIOUS).db, runtimes: runtimes(null) });
  const plan = await sessionPlan(deps, infoOf({ parentRunId: 7, continues: null }), { parentRunId: 7, continues: null });

  assert.deepEqual(plan, { id: null, continues: null, skipped: null });
});

it("the agent session's run row names the run that asked and, for a later message, the run it continues; it has no task and no PBI", async () => {
  const folder = await mkdtemp(join(tmpdir(), "agent-session-run-"));

  try {
    const { db, inserted } = dbWith(PREVIOUS);
    const deps = depsOf({ db, runtimes: runtimes(KEPT), usageStore: new JsonlUsageStore(folder), prices: new PriceBook() });
    const info = infoOf({ parentRunId: 7, continues: { runId: 41, conversationId: "conv-earlier" } });
    const session = await AgentRunSession.begin(deps, info);
    const opening = await (session as unknown as { opening(c: unknown, i: unknown, n: AgentRunInfo): Promise<{ firstMessage: string; conversation: { id: string; continues: string | null } }> }).opening(KEPT, { firstMessage: "<agent-session-message>q</agent-session-message>", limits: {}, perRunBudgetUsd: 1 }, info);

    assert.equal(session.runId, 55);
    assert.equal(inserted[0].parentRunId, 7);
    assert.equal(inserted[0].continuesRunId, 41);
    assert.equal(inserted[0].stage, "reviewer");
    assert.equal(inserted[0].pbiId, null);
    assert.equal(inserted[0].itemId, undefined);
    assert.equal(inserted[0].conversationId, session.conversationId);
    assert.equal(opening.firstMessage, "<agent-session-message>q</agent-session-message>");
    assert.equal(opening.conversation.id, session.conversationId);
    assert.equal(opening.conversation.continues, "conv-earlier");
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

it("what agent sessions cost counts in the asking run's spent budget", async () => {
  const folder = await mkdtemp(join(tmpdir(), "agent-session-spent-"));

  try {
    const deps = depsOf({ db: dbWith(null).db, runtimes: runtimes(null), usageStore: new JsonlUsageStore(folder), prices: new PriceBook() });
    const session = await AgentRunSession.begin(deps, { stage: "coordinator", pbiId: null, labels: {}, model: { provider: "anthropic", model: "claude-sonnet-5-5" }, promptVersion: "v1" });

    session.addSessionCost(0.25);
    session.addSessionCost(0.1);

    assert.equal(session.spentUsd, 0.35);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

it("while the agent runs, the asking run's spent budget is the live spend its budget stops on, a running sub-agent's estimate included until the result", async () => {
  const folder = await mkdtemp(join(tmpdir(), "agent-session-live-spend-"));

  try {
    const prices = new PriceBook();
    const deps = depsOf({ db: dbWith(null).db, runtimes: playing(LIVE_EVENTS), usageStore: new JsonlUsageStore(folder), prices });
    const session = await AgentRunSession.begin(deps, LIVE_INFO);
    const estimate = new SubSessionSpend(prices, LIVE_MODEL);
    const seen: Record<string, number> = {};
    const observe = (event: AgentEvent) => {
      seen[event.type] = session.spentUsd;
    };

    session.addSessionCost(0.25);
    estimate.progress("toolu_worker", LIVE_MODEL, { totalTokens: 300_000, toolUses: 100 });

    const run = await session.execute(LIVE_INFO, async () => inputObserving(observe));

    assert.equal(run.outcome, "success");
    assert.ok(seen.usage > 0.25);
    assert.equal(seen.session_progress, seen.usage + estimate.costUsd);
    assert.equal(seen.result, seen.usage);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
