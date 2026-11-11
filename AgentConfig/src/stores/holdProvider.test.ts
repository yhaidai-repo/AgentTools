import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { Pool } from "pg";
import type { AgentsGlobal } from "../models/AgentsGlobal";
import { JsonFileAgentConfigStore } from "./JsonFileAgentConfigStore";
import { PostgresAgentConfigStore } from "./PostgresAgentConfigStore";

const GLOBAL: AgentsGlobal = { paused: false, pausedUntil: null, dailyBudgetUsd: 10 };
const later = { until: "2099-01-02T00:00:00.000Z", reason: "later" };
const sooner = { until: "2099-01-01T00:00:00.000Z", reason: "sooner" };

async function checkHold(store: JsonFileAgentConfigStore | PostgresAgentConfigStore): Promise<void> {
  await store.ensureDefaults([], GLOBAL);
  await store.holdProvider("openai-codex", later);
  await store.holdProvider("openai-codex", sooner);
  await store.holdProvider("anthropic", sooner);

  const held = await store.getGlobal();

  assert.deepEqual(held.providerLimits, { "openai-codex": later, anthropic: sooner });
  assert.equal(held.dailyBudgetUsd, 10);

  await store.holdProvider("anthropic", later);

  assert.deepEqual((await store.getGlobal()).providerLimits?.anthropic, later);
}

// A pause, budget or framework save is made from settings read earlier: it must not write the holds back as it read them.
async function checkSavesKeepHolds(store: JsonFileAgentConfigStore | PostgresAgentConfigStore): Promise<void> {
  await store.ensureDefaults([], GLOBAL);

  const readBeforeTheHold = await store.getGlobal();

  await store.holdProvider("openai-codex", later);
  await store.saveGlobal({ ...readBeforeTheHold, paused: true, dailyBudgetUsd: 25 });

  const after = await store.getGlobal();

  assert.equal(after.paused, true);
  assert.equal(after.dailyBudgetUsd, 25);
  assert.deepEqual(after.providerLimits, { "openai-codex": later });

  await store.saveGlobal({ ...after, providerLimits: {} });

  assert.deepEqual((await store.getGlobal()).providerLimits, { "openai-codex": later });
}

async function checkClear(store: JsonFileAgentConfigStore | PostgresAgentConfigStore): Promise<void> {
  await store.ensureDefaults([], GLOBAL);
  await store.saveGlobal({ ...GLOBAL, paused: true });
  await store.holdProvider("openai-codex", later);
  await store.holdProvider("anthropic", sooner);
  await store.clearProviderLimits("openai-codex");

  const one = await store.getGlobal();

  assert.deepEqual(one.providerLimits, { anthropic: sooner });
  assert.equal(one.paused, true);

  await store.clearProviderLimits();

  const none = await store.getGlobal();

  assert.deepEqual(none.providerLimits, {});
  assert.equal(none.paused, true);
}

async function inFolder(run: (store: JsonFileAgentConfigStore) => Promise<void>): Promise<void> {
  const folder = await fs.mkdtemp(join(tmpdir(), "config-hold-"));

  try {
    await run(new JsonFileAgentConfigStore(join(folder, "agents.json")));
  } finally {
    await fs.rm(folder, { recursive: true, force: true });
  }
}

it("holds a provider in one write that keeps the longer hold and the other settings (file store)", async () => {
  await inFolder(checkHold);
});

it("a save of the other settings never writes the holds back (file store)", async () => {
  await inFolder(checkSavesKeepHolds);
});

it("clears one provider's hold or all of them, leaving the pause alone (file store)", async () => {
  await inFolder(checkClear);
});

const databaseUrl = process.env.AGENT_CONFIG_TEST_DATABASE_URL;

async function onDatabase(run: (store: PostgresAgentConfigStore, pool: Pool) => Promise<void>): Promise<void> {
  assert.equal(new URL(databaseUrl!).hostname, "127.0.0.1");

  const pool = new Pool({ connectionString: databaseUrl });
  const store = new PostgresAgentConfigStore(pool);

  try {
    await store.ensureSchema();
    await pool.query("DELETE FROM agent_config.global");
    await run(store, pool);
  } finally {
    await pool.end();
  }
}

it("holds a provider in one write that keeps the longer hold and the other settings (PostgreSQL)", { skip: !databaseUrl }, async () => {
  await onDatabase(async (store, pool) => {
    await checkHold(store);

    // A database with no settings row yet gets one holding the limit.
    await pool.query("DELETE FROM agent_config.global");
    await store.holdProvider("anthropic", sooner);

    assert.deepEqual((await store.getGlobal()).providerLimits, { anthropic: sooner });
  });
});

it("a save of the other settings never writes the holds back (PostgreSQL)", { skip: !databaseUrl }, async () => {
  await onDatabase((store) => checkSavesKeepHolds(store));
});

it("clears one provider's hold or all of them, leaving the pause alone (PostgreSQL)", { skip: !databaseUrl }, async () => {
  await onDatabase((store) => checkClear(store));
});

it("drops ended holds and a stored 'until' that is not a time when another provider is held (PostgreSQL)", { skip: !databaseUrl }, async () => {
  await onDatabase(async (store, pool) => {
    await store.ensureDefaults([], GLOBAL);
    await pool.query(
      "UPDATE agent_config.global SET value = jsonb_set(value, '{providerLimits}', $1::jsonb) WHERE id = 1",
      [JSON.stringify({ ended: { until: "2000-01-01T00:00:00.000Z", reason: "ended" }, broken: { until: "not a time", reason: "broken" }, "openai-codex": { until: "tomorrow-ish", reason: "broken too" } })],
    );

    await store.holdProvider("openai-codex", sooner);

    assert.deepEqual((await store.getGlobal()).providerLimits, { "openai-codex": sooner });
  });
});
