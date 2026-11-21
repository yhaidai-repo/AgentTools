import assert from "node:assert/strict";
import { it } from "node:test";
import { depsOf, fakeDb } from "../limits/fakes";
import type { AgentRunInfo } from "../models/AgentRunInfo";
import { planConversation } from "./planConversation";

const KEPT = { exists: async () => true, toolCalls: async () => [], remove: async () => undefined };
const PREVIOUS = { id: 41, stage: "research", itemId: "XT-1", promptVersion: "v1", model: "claude-opus-5-5", conversationId: "conv-earlier", continuesRunId: null, outcome: "turn-limit", startOver: false, startedAt: new Date(), endedAt: new Date() };

function infoOn(model: string, provider: string): AgentRunInfo {
  return { stage: "research", pbiId: null, itemId: "XT-1", labels: { agent: "research" }, model: { provider, model }, promptVersion: "v1" };
}

const deps = () => depsOf({ db: fakeDb([PREVIOUS]).db, runtimes: { get: () => ({ conversations: KEPT }) } });

it("continues the earlier run's conversation when the task runs on the same model", async () => {
  const plan = await planConversation(deps(), infoOn("claude-opus-5-5", "anthropic"));

  assert.equal(plan.continues?.id, 41);
  assert.equal(plan.skipped, null);
});

it("starts fresh, saying why, when the task's model changed since the earlier run", async () => {
  const plan = await planConversation(deps(), infoOn("claude-haiku-5-5", "anthropic"));

  assert.equal(plan.continues, null);
  assert.equal(plan.skipped, "the model changed (claude-opus-5-5 → claude-haiku-5-5)");
});
