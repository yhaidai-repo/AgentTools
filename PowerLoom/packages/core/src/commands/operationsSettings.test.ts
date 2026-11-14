import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CommandContext } from "../models/CommandContext";
import { NO_OPERATIONS_SAVED, effectiveOperations, readOperationsView } from "../operationsSettings";
import { runCommand } from "./runCommand";
import { saveOperationsSettingsCommand } from "./saveOperationsSettingsCommand";

// The config table as one key → value map.
function contextOf(store: Map<string, unknown>): CommandContext {
  const db = {
    select: () => ({ from: () => ({ where: async () => [...store.entries()].map(([key, value]) => ({ key, value })) }) }),
    insert: () => ({ values: (row: { key: string; value: unknown }) => ({ onConflictDoUpdate: async () => { store.set(row.key, row.value); } }) }),
  };

  return { db } as unknown as CommandContext;
}

describe("effectiveOperations", () => {
  it("is the built-in defaults when nothing is saved and .env sets nothing", () => {
    const values = effectiveOperations(NO_OPERATIONS_SAVED, {});

    assert.deepEqual(values, { maxParallelRuns: 1, toolCallRetentionDays: 90, dataAccessRetentionDays: 365, unattributedRunEventDays: 90, sqlLocalMemoryMb: 4096, mcpIdleMinutes: 30, providerLimitFallbackMinutes: 60, alwaysHiddenTypes: ["server-names", "hostnames", "real-names", "secrets", "addresses"] });
  });

  it("takes the .env values as the defaults, an empty or invalid one as unset", () => {
    const values = effectiveOperations(NO_OPERATIONS_SAVED, { RUNNER_MAX_PARALLEL_RUNS: "6", TOOL_CALL_RETENTION_DAYS: "", DATA_ACCESS_RETENTION_DAYS: "soon", MCP_IDLE_MINUTES: "5", SQL_LOCAL_MEMORY_MB: "8192" });

    assert.deepEqual(values, { maxParallelRuns: 6, toolCallRetentionDays: 90, dataAccessRetentionDays: 365, unattributedRunEventDays: 90, sqlLocalMemoryMb: 8192, mcpIdleMinutes: 5, providerLimitFallbackMinutes: 60, alwaysHiddenTypes: ["server-names", "hostnames", "real-names", "secrets", "addresses"] });
  });

  it("lets a saved value win over .env", () => {
    const values = effectiveOperations({ ...NO_OPERATIONS_SAVED, maxParallelRuns: 2 }, { RUNNER_MAX_PARALLEL_RUNS: "3", MCP_IDLE_MINUTES: "9" });

    assert.deepEqual([values.maxParallelRuns, values.mcpIdleMinutes], [2, 9]);
  });
});

describe("operations.saveSettings", () => {
  it("saves only the fields given and keeps the others", async () => {
    const store = new Map<string, unknown>([["operations", { ...NO_OPERATIONS_SAVED, mcpIdleMinutes: 10 }]]);

    const result = await runCommand(saveOperationsSettingsCommand, contextOf(store), { maxParallelRuns: 2 });

    assert.equal(result.ok, true);
    assert.deepEqual(store.get("operations"), { ...NO_OPERATIONS_SAVED, mcpIdleMinutes: 10, maxParallelRuns: 2 });
  });

  it("saves the usage limit wait, within 1 minute and a week, and takes its .env default", async () => {
    const store = new Map<string, unknown>();

    const saved = await runCommand(saveOperationsSettingsCommand, contextOf(store), { providerLimitFallbackMinutes: 30 });
    const tooLong = await runCommand(saveOperationsSettingsCommand, contextOf(store), { providerLimitFallbackMinutes: 10081 });

    assert.equal(saved.ok && saved.value.effective.providerLimitFallbackMinutes, 30);
    assert.deepEqual(store.get("operations"), { ...NO_OPERATIONS_SAVED, providerLimitFallbackMinutes: 30 });
    assert.equal(tooLong.ok, false);
    assert.equal(effectiveOperations(NO_OPERATIONS_SAVED, { PROVIDER_LIMIT_FALLBACK_MINUTES: "15" }).providerLimitFallbackMinutes, 15);
  });

  it("puts the .env default back for a field given as null", async () => {
    const store = new Map<string, unknown>([["operations", { ...NO_OPERATIONS_SAVED, maxParallelRuns: 3 }]]);

    const result = await runCommand(saveOperationsSettingsCommand, contextOf(store), { maxParallelRuns: null });

    assert.deepEqual(store.get("operations"), NO_OPERATIONS_SAVED);
    assert.equal(result.ok && result.value.effective.maxParallelRuns, 1);
  });

  it("saves the PowerLoom-wide sensitive types and keeps the other fields", async () => {
    const store = new Map<string, unknown>([["operations", { ...NO_OPERATIONS_SAVED, mcpIdleMinutes: 10 }]]);

    const result = await runCommand(saveOperationsSettingsCommand, contextOf(store), { alwaysHiddenTypes: ["secrets", "addresses"] });

    assert.deepEqual(store.get("operations"), { ...NO_OPERATIONS_SAVED, mcpIdleMinutes: 10, alwaysHiddenTypes: ["secrets", "addresses"] });
    assert.deepEqual(result.ok && result.value.effective.alwaysHiddenTypes, ["secrets", "addresses"]);
  });

  it("can't turn secrets off: a list without it is saved and applies with it, an empty list leaves only secrets", async () => {
    const store = new Map<string, unknown>();

    const without = await runCommand(saveOperationsSettingsCommand, contextOf(store), { alwaysHiddenTypes: ["hostnames"] });
    const none = await runCommand(saveOperationsSettingsCommand, contextOf(store), { alwaysHiddenTypes: [] });

    assert.deepEqual(without.ok && without.value.saved.alwaysHiddenTypes, ["hostnames", "secrets"]);
    assert.deepEqual(none.ok && none.value.saved.alwaysHiddenTypes, ["secrets"]);
    assert.deepEqual(none.ok && none.value.effective.alwaysHiddenTypes, ["secrets"]);
  });

  it("applies secrets even when a stored record has no list or a list without it", () => {
    const missing = effectiveOperations({ ...NO_OPERATIONS_SAVED, alwaysHiddenTypes: undefined as never }, {});
    const stored = effectiveOperations({ ...NO_OPERATIONS_SAVED, alwaysHiddenTypes: ["addresses"] }, {});

    assert.deepEqual(missing.alwaysHiddenTypes, ["server-names", "hostnames", "real-names", "secrets", "addresses"]);
    assert.deepEqual(stored.alwaysHiddenTypes, ["secrets", "addresses"]);
  });

  it("puts all five PowerLoom-wide types back for null", async () => {
    const store = new Map<string, unknown>([["operations", { ...NO_OPERATIONS_SAVED, alwaysHiddenTypes: ["secrets"] }]]);

    const result = await runCommand(saveOperationsSettingsCommand, contextOf(store), { alwaysHiddenTypes: null });

    assert.deepEqual(store.get("operations"), NO_OPERATIONS_SAVED);
    assert.deepEqual(result.ok && result.value.effective.alwaysHiddenTypes, ["server-names", "hostnames", "real-names", "secrets", "addresses"]);
  });

  it("refuses an unknown type, and phi (only a vault or a task adds it), and saves nothing", async () => {
    const store = new Map<string, unknown>();

    const unknown = await runCommand(saveOperationsSettingsCommand, contextOf(store), { alwaysHiddenTypes: ["passwords"] as never });
    const phi = await runCommand(saveOperationsSettingsCommand, contextOf(store), { alwaysHiddenTypes: ["phi"] as never });

    assert.deepEqual([unknown.ok, phi.ok], [false, false]);
    assert.equal(store.size, 0);
  });

  it("refuses parallel runs outside 1 to 4 and saves nothing", async () => {
    const store = new Map<string, unknown>();

    const tooMany = await runCommand(saveOperationsSettingsCommand, contextOf(store), { maxParallelRuns: 5 });
    const none = await runCommand(saveOperationsSettingsCommand, contextOf(store), { maxParallelRuns: 0 });
    const half = await runCommand(saveOperationsSettingsCommand, contextOf(store), { maxParallelRuns: 1.5 });

    assert.deepEqual([tooMany.ok, none.ok, half.ok], [false, false, false]);
    assert.equal(store.size, 0);
  });

  it("is read back as the saved and the effective values, the section settings.get shows", async () => {
    const store = new Map<string, unknown>([["operations", { ...NO_OPERATIONS_SAVED, toolCallRetentionDays: 14 }]]);

    const view = await readOperationsView(contextOf(store).db, { MCP_IDLE_MINUTES: "7" });

    assert.deepEqual([view.saved.toolCallRetentionDays, view.saved.mcpIdleMinutes], [14, null]);
    assert.deepEqual([view.effective.toolCallRetentionDays, view.effective.mcpIdleMinutes], [14, 7]);
    assert.deepEqual([view.defaults.toolCallRetentionDays, view.defaults.mcpIdleMinutes], [90, 7]);
    assert.equal(view.saved.alwaysHiddenTypes, null);
    assert.equal(view.effective.alwaysHiddenTypes.length, 5);
  });
});
