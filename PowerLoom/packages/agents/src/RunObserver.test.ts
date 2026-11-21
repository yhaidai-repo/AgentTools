import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentEvent } from "@agenttools/runtime";
import { PriceBook, SubSessionSpend } from "@agenttools/usage";
import { RunObserver } from "./RunObserver";

const BUDGET_USD = 30;

function observerWith(bookedUsd: () => number, subSessions: SubSessionSpend, sessionUsd: () => number = () => 0): RunObserver {
  const tracker = { addSubscription() {}, add() {}, get costUsd() { return bookedUsd(); } };
  const guard = { isRunOverBudget: (spentUsd: number) => spentUsd > BUDGET_USD };

  return new RunObserver(tracker as never, guard as never, async () => undefined, { observe: async () => undefined } as never, sessionUsd, subSessions);
}

function progress(seq: number, totalTokens: number, toolUses: number): AgentEvent {
  return { type: "session_progress", sessionId: "toolu_planner", totalTokens, toolUses, durationMs: 1000, lastToolName: "Bash", model: "claude-opus-5-5", runId: "9", seq, at: new Date() };
}

function result(seq: number): AgentEvent {
  return { type: "result", reason: "success", turns: 1, durationMs: 1000, providerCostUsd: null, message: null, runId: "9", seq, at: new Date() };
}

function correction(seq: number, model = "claude-opus-5-5"): AgentEvent {
  return { type: "usage", model, inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, correction: true, runId: "9", seq, at: new Date() };
}

describe("RunObserver budget", () => {
  it("stops a run whose sub-agent passes the budget before the SDK books its tokens", async () => {
    const observer = observerWith(() => 10, new SubSessionSpend(new PriceBook(), "claude-opus-5-5"));

    // About 300k tokens of context re-read for 100 turns: $6 of cache reads, plus $8.40 for the growth.
    await observer.observe(progress(1, 300_000, 100));
    assert.equal(observer.isBudgetAbort, false);

    await observer.observe(progress(2, 400_000, 200));

    assert.equal(observer.isBudgetAbort, true);
    assert.equal(observer.abort.signal.reason, "budget-exceeded");
  });

  it("drops the estimate once the result follows the correction that books the sub-agents' tokens, so nothing counts twice", async () => {
    let bookedUsd = 0;
    const subSessions = new SubSessionSpend(new PriceBook(), "claude-opus-5-5");
    const observer = observerWith(() => bookedUsd, subSessions);

    await observer.observe(progress(1, 300_000, 100));
    bookedUsd = subSessions.costUsd;
    await observer.observe(correction(2));
    await observer.observe(result(3));

    assert.equal(subSessions.costUsd, 0);
    assert.equal(observer.isBudgetAbort, false);
  });

  it("settles the estimate at the result when no correction was emitted", async () => {
    const subSessions = new SubSessionSpend(new PriceBook(), "claude-opus-5-5");
    const observer = observerWith(() => 0, subSessions);

    await observer.observe(progress(1, 300_000, 100));
    assert.ok(subSessions.costUsd > 0);

    await observer.observe(result(2));

    assert.equal(subSessions.costUsd, 0);
  });

  it("keeps the estimate through the corrections of several models until the result", async () => {
    const subSessions = new SubSessionSpend(new PriceBook(), "claude-opus-5-5");
    const observer = observerWith(() => 0, subSessions);

    await observer.observe(progress(1, 300_000, 100));
    await observer.observe(correction(2));
    await observer.observe(correction(3, "claude-haiku-4-5"));
    assert.ok(subSessions.costUsd > 0);

    await observer.observe(result(4));

    assert.equal(subSessions.costUsd, 0);
  });
});

describe("RunObserver exact run threshold", () => {
  for (const spent of [BUDGET_USD - Number.EPSILON * BUDGET_USD, BUDGET_USD, BUDGET_USD + Number.EPSILON * BUDGET_USD]) {
    it(`reports and enforces raw spend ${spent} without rounding`, async () => {
      const observer = observerWith(() => spent, new SubSessionSpend(new PriceBook(), "claude-opus-5-5"));

      await observer.observe(correction(1));

      assert.equal(observer.spentUsd, spent);
      assert.equal(observer.isBudgetAbort, spent > BUDGET_USD);
      assert.equal(observer.abort.signal.aborted, spent > BUDGET_USD);
    });
  }
});

describe("RunObserver live spend", () => {
  it("adds booked usage, what finished agent sessions cost and the running sub-agents' estimate", async () => {
    const subSessions = new SubSessionSpend(new PriceBook(), "claude-opus-5-5");
    const observer = observerWith(() => 3, subSessions, () => 2);

    await observer.observe(progress(1, 300_000, 100));

    assert.ok(subSessions.costUsd > 0);
    assert.equal(observer.spentUsd, 3 + 2 + subSessions.costUsd);
  });

  it("stops the run on that spend, so what finished agent sessions cost counts against the budget too", async () => {
    const observer = observerWith(() => 10, new SubSessionSpend(new PriceBook(), "claude-opus-5-5"), () => 6);

    await observer.observe(progress(1, 300_000, 100));

    assert.ok(observer.spentUsd > BUDGET_USD);
    assert.equal(observer.isBudgetAbort, true);
  });

  it("counts a settled sub-agent once: after the result its booked usage replaces the estimate", async () => {
    let bookedUsd = 0;
    const subSessions = new SubSessionSpend(new PriceBook(), "claude-opus-5-5");
    const observer = observerWith(() => bookedUsd, subSessions, () => 2);

    await observer.observe(progress(1, 300_000, 100));
    bookedUsd = subSessions.costUsd;
    await observer.observe(correction(2));
    await observer.observe(result(3));

    assert.equal(observer.spentUsd, bookedUsd + 2);
  });
});
