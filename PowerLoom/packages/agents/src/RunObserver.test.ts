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

// A tracker whose every correction books `perCorrectionUsd` on top of `startUsd`, as an SDK result mid-run does.
function observerBooking(startUsd: number, perCorrectionUsd: number, subSessions: SubSessionSpend): RunObserver {
  let bookedUsd = startUsd;
  const tracker = { addSubscription() {}, add() { bookedUsd += perCorrectionUsd; }, get costUsd() { return bookedUsd; } };
  const guard = { isRunOverBudget: (spentUsd: number) => spentUsd > BUDGET_USD };

  return new RunObserver(tracker as never, guard as never, async () => undefined, { observe: async () => undefined } as never, () => 0, subSessions);
}

function abortedResult(seq: number): AgentEvent {
  return { type: "result", reason: "aborted", turns: 1, durationMs: 1000, providerCostUsd: null, message: null, runId: "9", seq, at: new Date() };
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
    const probe = new SubSessionSpend(new PriceBook(), "claude-opus-5-5");

    probe.progress("toolu_planner", "claude-opus-5-5", { totalTokens: 300_000, toolUses: 100 });

    const subSessions = new SubSessionSpend(new PriceBook(), "claude-opus-5-5");
    const observer = observerBooking(0, probe.costUsd, subSessions);

    await observer.observe(progress(1, 300_000, 100));
    await observer.observe(correction(2));
    await observer.observe(result(3));

    assert.equal(observer.isBudgetAbort, false);
    assert.ok(Math.abs(observer.spentUsd - probe.costUsd) < 1e-9);
  });
});

describe("RunObserver unbooked sub-agent spend (KI-029)", () => {
  it("hands a budget abort the running sub-agents' estimate that stopped it, so the run records it", async () => {
    const subSessions = new SubSessionSpend(new PriceBook(), "claude-opus-5-5");
    const observer = observerWith(() => 10, subSessions);

    await observer.observe(progress(1, 300_000, 100));
    await observer.observe(progress(2, 400_000, 200));

    assert.equal(observer.isBudgetAbort, true);
    assert.ok(observer.unbookedSubSessionUsd > 0);
    assert.equal(observer.unbookedSubSessionUsd, subSessions.costUsd);
  });

  it("hands nothing to a run under its budget, though sub-agents are still running", async () => {
    const subSessions = new SubSessionSpend(new PriceBook(), "claude-opus-5-5");
    const observer = observerWith(() => 0, subSessions);

    await observer.observe(progress(1, 300_000, 100));

    assert.ok(subSessions.costUsd > 0);
    assert.equal(observer.unbookedSubSessionUsd, 0);
  });

  it("keeps the estimate through the closing result the runtime yields after the abort, which books nothing", async () => {
    const subSessions = new SubSessionSpend(new PriceBook(), "claude-opus-5-5");
    const observer = observerWith(() => 10, subSessions);

    await observer.observe(progress(1, 300_000, 100));
    await observer.observe(progress(2, 400_000, 200));

    const atAbort = observer.unbookedSubSessionUsd;

    await observer.observe(abortedResult(3));

    assert.equal(observer.isBudgetAbort, true);
    assert.ok(atAbort > 0);
    assert.equal(observer.unbookedSubSessionUsd, atAbort);
  });

  it("keeps the guard's figure at the abort: progress while sub-agents wind down adds nothing", async () => {
    const subSessions = new SubSessionSpend(new PriceBook(), "claude-opus-5-5");
    const observer = observerWith(() => 10, subSessions);

    await observer.observe(progress(1, 300_000, 100));
    await observer.observe(progress(2, 400_000, 200));

    const atAbort = observer.unbookedSubSessionUsd;

    await observer.observe(progress(3, 500_000, 300));
    await observer.observe(abortedResult(4));

    assert.equal(observer.isBudgetAbort, true);
    assert.equal(observer.unbookedSubSessionUsd, atAbort);
  });

  it("takes out of the abort's estimate what a correction after it booked", async () => {
    const subSessions = new SubSessionSpend(new PriceBook(), "claude-opus-5-5");
    const observer = observerBooking(10, 5, subSessions);

    await observer.observe(progress(1, 300_000, 100));
    await observer.observe(progress(2, 400_000, 200));

    const atAbort = observer.unbookedSubSessionUsd;

    await observer.observe(correction(3));
    await observer.observe(abortedResult(4));

    assert.ok(Math.abs(observer.unbookedSubSessionUsd - (atAbort - 5)) < 1e-9);
  });
});

describe("RunObserver corrections mid-run (KI-029)", () => {
  it("doesn't count a sub-agent both booked and estimated when an SDK result books it mid-run", async () => {
    const subSessions = new SubSessionSpend(new PriceBook(), "claude-opus-5-5");
    const observer = observerBooking(0, 4, subSessions);

    await observer.observe(progress(1, 300_000, 100));

    const estimated = subSessions.costUsd;

    await observer.observe(correction(2));

    assert.ok(estimated > 4);
    assert.ok(Math.abs(observer.spentUsd - estimated) < 1e-9, "the booked $4 replaces $4 of the estimate");
  });

  it("drops the estimate to zero, never below, when a correction books more than it held", async () => {
    const subSessions = new SubSessionSpend(new PriceBook(), "claude-opus-5-5");
    const observer = observerBooking(0, 1_000, subSessions);

    await observer.observe(progress(1, 300_000, 100));
    await observer.observe(correction(2));

    assert.equal(subSessions.costUsd, 0);
    assert.equal(observer.spentUsd, 1_000);
  });
});

describe("RunObserver sub-agent turns", () => {
  it("don't stop the run, however many there are, while its budget still does", async () => {
    let bookedUsd = 1;
    const observer = observerWith(() => bookedUsd, new SubSessionSpend(new PriceBook(), "claude-opus-5-5"));

    await observer.observe({ type: "sub_agent_turn", subAgentId: "toolu_planner", turns: 5000, maxTurns: 200, runId: "9", seq: 1, at: new Date() });
    assert.equal(observer.abort.signal.aborted, false);

    bookedUsd = BUDGET_USD + 1;
    await observer.observe(correction(2));

    assert.equal(observer.abort.signal.reason, "budget-exceeded");
  });
});
