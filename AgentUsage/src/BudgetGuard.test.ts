import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { BudgetGuard, RESERVATION_HOLD_REASON } from "./BudgetGuard";
import { BudgetReservations } from "./BudgetReservations";
import { budgetDayStart } from "./budgetDay";
import { PriceBook } from "./PriceBook";
import { JsonlUsageStore } from "./stores/JsonlUsageStore";
import { UsageTracker } from "./UsageTracker";
import type { BudgetPolicy } from "./models/BudgetPolicy";
import type { UsageLabels } from "./models/UsageLabels";
import type { UsageRecord } from "./models/UsageRecord";
import type { UsageStore } from "./models/UsageStore";

// A store whose cost read takes a moment, as Postgres does: the window two unguarded starts race through.
function storeSpending(spent: Record<string, number>, delayMs = 5): UsageStore {
  const costSince = async (_from: Date, match: UsageLabels) => {
    await new Promise((resolve) => setTimeout(resolve, delayMs));

    return match.agent ? spent[String(match.agent)] ?? 0 : Object.values(spent).reduce((sum, cost) => sum + cost, 0);
  };

  return { costSince } as unknown as UsageStore;
}

function storeKeepingReads(spent: Record<string, number>, reads: { from: Date; match: UsageLabels }[]): UsageStore {
  const store = storeSpending(spent, 0);
  const costSince = (from: Date, match: UsageLabels) => {
    reads.push({ from, match });

    return store.costSince(from, match);
  };

  return { costSince } as unknown as UsageStore;
}

function finishedRun(agent: string): UsageRecord {
  const tracker = new UsageTracker(`run-${agent}`, { agent }, new PriceBook());

  tracker.add({ runId: `run-${agent}`, model: "claude-opus-5-5", inputTokens: 1000, outputTokens: 500, cacheReadTokens: 0, cacheWriteTokens: 0 });

  return tracker.finish({ outcome: "success", turns: 1, usageComplete: true });
}

const POLICY: BudgetPolicy = { perRunUsd: 5, daily: [{ match: { agent: "coder" }, limitUsd: 10 }, { match: {}, limitUsd: 20 }] };
const NOW = new Date("2026-11-21T15:30:00Z");
const BUDGET_DAY_START = new Date("2026-11-21T00:00:00Z");

describe("BudgetGuard.canStart", () => {
  it("allows a start while the day's spend is under every applicable budget", async () => {
    const guard = new BudgetGuard(POLICY, storeSpending({ coder: 9.5 }), new BudgetReservations());

    assert.deepEqual(await guard.canStart({ agent: "coder" }), { allowed: true, reason: null });
  });

  it("refuses once the agent's or the global budget is reached", async () => {
    const agent = new BudgetGuard(POLICY, storeSpending({ coder: 10 }), new BudgetReservations());
    const global = new BudgetGuard(POLICY, storeSpending({ coder: 4, other: 16 }), new BudgetReservations());

    assert.match((await agent.canStart({ agent: "coder" })).reason ?? "", /Daily budget reached for \{"agent":"coder"\}: \$10.00 spent of \$10.00/);
    assert.match((await global.canStart({ agent: "coder" })).reason ?? "", /Daily budget reached for all runs: \$20.00 spent of \$20.00/);
  });

  it("says plainly that runs in progress hold the budget when only their reservations fill it, not that it was reached", async () => {
    const ledger = new BudgetReservations();
    const guard = new BudgetGuard(POLICY, storeSpending({}), ledger);

    ledger.add({ agent: "coder" }, 10);

    const reason = (await guard.canStart({ agent: "coder" })).reason ?? "";

    assert.equal(reason, `${RESERVATION_HOLD_REASON} the daily budget for {"agent":"coder"} ($10.00 reserved, $0.00 spent, of $10.00)`);
    assert.doesNotMatch(reason, /reached/);
  });
});

describe("BudgetGuard.reserve", () => {
  it("lets concurrent starts through only while what is spent and reserved stays under the daily budget", async () => {
    const ledger = new BudgetReservations();
    const guard = new BudgetGuard(POLICY, storeSpending({ coder: 2 }), ledger);

    // 2 spent, each run reserves 5: the first sees 2, the second 7, the third 12 and is refused.
    const starts = await Promise.all([1, 2, 3].map(() => guard.reserve({ agent: "coder" }, 5)));

    assert.deepEqual(starts.map((start) => start.allowed), [true, true, false]);
    assert.match(starts[2].reason ?? "", /runs in progress hold the daily budget for \{"agent":"coder"\} \(\$10.00 reserved, \$2.00 spent, of \$10.00\)/);
    assert.equal(ledger.count, 2);
  });

  it("frees the share when a run settles, so the next start fits again", async () => {
    const ledger = new BudgetReservations();
    const guard = new BudgetGuard(POLICY, storeSpending({ coder: 6 }), ledger);
    const first = await guard.reserve({ agent: "coder" }, 5);
    const refused = await guard.reserve({ agent: "coder" }, 5);

    first.reservation?.release();

    const again = await guard.reserve({ agent: "coder" }, 5);

    assert.equal(refused.allowed, false);
    assert.equal(again.allowed, true);
    assert.equal(ledger.count, 1);
  });

  it("counts a reservation only against the budgets its labels match", async () => {
    const ledger = new BudgetReservations();
    const guard = new BudgetGuard(POLICY, storeSpending({ coder: 0, writer: 0 }), ledger);

    await guard.reserve({ agent: "writer" }, 9);
    await guard.reserve({ agent: "writer" }, 9);

    const coder = await guard.reserve({ agent: "coder" }, 5);
    const writer = await guard.reserve({ agent: "writer" }, 5);

    assert.equal(coder.allowed, true, "the writers' 18 reserved stay under the global 20 and don't touch the coder's budget");
    assert.equal(writer.allowed, false);
    assert.match(writer.reason ?? "", /hold the daily budget for all runs \(\$23.00 reserved, \$0.00 spent/);
  });

  it("keeps deciding after a store failure", async () => {
    const ledger = new BudgetReservations();
    let fail = true;
    const store = { costSince: async () => { if (fail) throw new Error("down"); return 0; } } as unknown as UsageStore;
    const guard = new BudgetGuard(POLICY, store, ledger);

    await assert.rejects(guard.reserve({ agent: "coder" }, 5), /down/);
    fail = false;
    assert.equal((await guard.reserve({ agent: "coder" }, 5)).allowed, true);
  });
});

describe("BudgetGuard exact boundaries", () => {
  for (const spent of [0.29999999999999993, 0.3, 0.30000000000000004]) {
    it(`keeps raw fractional spend ${spent} at both enforcement thresholds`, async () => {
      const policy = { perRunUsd: 0.3, daily: [{ match: { agent: "coder" }, limitUsd: 0.3 }] };
      const guard = new BudgetGuard(policy, storeSpending({ coder: spent }), new BudgetReservations());
      const [snapshot] = await guard.snapshot({ agent: "coder" }, NOW);

      assert.equal(snapshot.spentUsd, spent);
      assert.equal(snapshot.remainingUsd, 0.3 - spent);
      assert.equal((await guard.canStart({ agent: "coder" }, NOW)).allowed, spent < 0.3);
      assert.equal(guard.isRunOverBudget(spent), spent > 0.3);
    });
  }

  it("shows untouched budgets when there is no usage or reservation", async () => {
    const guard = new BudgetGuard(POLICY, storeSpending({}), new BudgetReservations());

    assert.deepEqual(await guard.snapshot({ agent: "coder" }, NOW), [
      { match: { agent: "coder" }, limitUsd: 10, spentUsd: 0, reservedUsd: 0, remainingUsd: 10 },
      { match: {}, limitUsd: 20, spentUsd: 0, reservedUsd: 0, remainingUsd: 20 },
    ]);
  });

  it("reads the new UTC day while active reservations keep their scopes across midnight", async () => {
    const reads: { from: Date; match: UsageLabels }[] = [];
    const ledger = new BudgetReservations();
    const guard = new BudgetGuard(POLICY, storeKeepingReads({ coder: 1, writer: 2 }, reads), ledger);
    const held = ledger.add({ agent: "writer" }, 0.125);

    await guard.snapshot({ agent: "coder" }, new Date("2026-11-21T23:59:59.999Z"));

    const next = await guard.snapshot({ agent: "coder" }, new Date("2026-11-22T00:00:00Z"));

    assert.deepEqual(reads.map((read) => read.from.toISOString()), [
      "2026-11-21T00:00:00.000Z", "2026-11-21T00:00:00.000Z",
      "2026-11-22T00:00:00.000Z", "2026-11-22T00:00:00.000Z",
    ]);
    assert.deepEqual(next.map((budget) => budget.reservedUsd), [0, 0.125]);
    assert.equal(ledger.count, 1);

    held.release();

    assert.deepEqual((await guard.snapshot({ agent: "coder" }, NOW)).map((budget) => budget.reservedUsd), [0, 0]);
  });

  it("observes concurrent reservations and releases without taking a reservation itself", async () => {
    const ledger = new BudgetReservations();
    const guard = new BudgetGuard(POLICY, storeSpending({ coder: 0 }), ledger);
    const starts = await Promise.all([guard.reserve({ agent: "coder" }, 5, NOW), guard.reserve({ agent: "coder" }, 5, NOW)]);
    const first = await guard.snapshot({ agent: "coder" }, NOW);
    const second = await guard.snapshot({ agent: "coder" }, NOW);

    assert.deepEqual(starts.map((start) => start.allowed), [true, true]);
    assert.deepEqual(first, second);
    assert.equal(first[0].reservedUsd, 10);
    assert.equal(ledger.count, 2);
    assert.equal((await guard.canStart({ agent: "coder" }, NOW)).allowed, false);

    starts[0].reservation?.release();

    assert.equal((await guard.snapshot({ agent: "coder" }, NOW))[0].reservedUsd, 5);
    assert.equal((await guard.canStart({ agent: "coder" }, NOW)).allowed, true);
    assert.equal(ledger.count, 1);
  });
});

describe("BudgetGuard.snapshot", () => {
  it("shows each daily budget the labels fall under with the day's stored spend, the active reservations and what is left", async () => {
    const ledger = new BudgetReservations();
    const guard = new BudgetGuard(POLICY, storeSpending({ coder: 4, writer: 6 }), ledger);

    ledger.add({ agent: "coder" }, 5);
    ledger.add({ agent: "writer" }, 3);

    assert.deepEqual(await guard.snapshot({ agent: "coder" }, NOW), [
      { match: { agent: "coder" }, limitUsd: 10, spentUsd: 4, reservedUsd: 5, remainingUsd: 1 },
      { match: {}, limitUsd: 20, spentUsd: 10, reservedUsd: 8, remainingUsd: 2 },
    ]);
  });

  it("reads the store from the start of the budget day", async () => {
    const reads: { from: Date; match: UsageLabels }[] = [];
    const guard = new BudgetGuard(POLICY, storeKeepingReads({ coder: 4 }, reads), new BudgetReservations());

    await guard.snapshot({ agent: "coder" }, NOW);

    assert.deepEqual(reads, [{ from: BUDGET_DAY_START, match: { agent: "coder" } }, { from: BUDGET_DAY_START, match: {} }]);
  });

  it("leaves out the daily budgets the labels don't fall under", async () => {
    const guard = new BudgetGuard(POLICY, storeSpending({ coder: 4, writer: 6 }), new BudgetReservations());

    assert.deepEqual(await guard.snapshot({ agent: "writer" }, NOW), [{ match: {}, limitUsd: 20, spentUsd: 10, reservedUsd: 0, remainingUsd: 10 }]);
  });

  it("keeps an overrun visible: what is left goes below zero", async () => {
    const ledger = new BudgetReservations();
    const guard = new BudgetGuard(POLICY, storeSpending({ coder: 12 }), ledger);

    ledger.add({ agent: "coder" }, 5);

    const [agent] = await guard.snapshot({ agent: "coder" }, NOW);

    assert.equal(agent.remainingUsd, -7);
  });

  it("refuses a start exactly when the same reading leaves nothing of a daily budget", async () => {
    const ledger = new BudgetReservations();
    const guard = new BudgetGuard(POLICY, storeSpending({ coder: 6 }), ledger);

    ledger.add({ agent: "coder" }, 4);

    const [agent] = await guard.snapshot({ agent: "coder" }, NOW);
    const decision = await guard.canStart({ agent: "coder" }, NOW);

    assert.equal(agent.remainingUsd, 0);
    assert.equal(decision.allowed, false);
    assert.match(decision.reason ?? "", /hold the daily budget for \{"agent":"coder"\} \(\$4.00 reserved, \$6.00 spent, of \$10.00\)/);
  });

  it("reads without reserving, releasing or writing, so repeated snapshots leave the reservations and stored records as they were", async (t) => {
    const folder = await mkdtemp(join(tmpdir(), "budget-snapshot-"));

    t.after(() => rm(folder, { recursive: true, force: true }));

    const store = new JsonlUsageStore(folder);
    const ledger = new BudgetReservations();
    const guard = new BudgetGuard(POLICY, store, ledger);
    const query = { from: new Date(0), match: { agent: "coder" } };

    await store.saveRecord(finishedRun("coder"));
    ledger.add({ agent: "coder" }, 5);

    const stored = await store.records(query);
    const first = await guard.snapshot({ agent: "coder" });
    const second = await guard.snapshot({ agent: "coder" });

    assert.deepEqual(second, first);
    assert.ok(first[0].spentUsd > 0);
    assert.equal(first[0].spentUsd, await store.costSince(budgetDayStart(), { agent: "coder" }));
    assert.equal(first[0].reservedUsd, 5);
    assert.equal(ledger.count, 1);
    assert.deepEqual(await store.records(query), stored);
  });
});
