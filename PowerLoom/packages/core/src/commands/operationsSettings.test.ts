import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { confluenceAccessOf } from "../confluenceAccess";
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

    assert.deepEqual(values, { maxParallelRuns: 1, toolCallRetentionDays: 90, dataAccessRetentionDays: 365, confluenceSite: null, confluenceEmail: null, sqlLocalMemoryMb: 4096, mcpIdleMinutes: 30, alwaysHiddenTypes: ["server-names", "hostnames", "real-names", "secrets", "addresses"] });
  });

  it("takes the .env values as the defaults, an empty or invalid one as unset", () => {
    const values = effectiveOperations(NO_OPERATIONS_SAVED, { RUNNER_MAX_PARALLEL_RUNS: "6", TOOL_CALL_RETENTION_DAYS: "", DATA_ACCESS_RETENTION_DAYS: "soon", MCP_IDLE_MINUTES: "5", SQL_LOCAL_MEMORY_MB: "8192", CONFLUENCE_SITE: " https://example.atlassian.net/ ", CONFLUENCE_EMAIL: "me@example.test" });

    assert.deepEqual(values, { maxParallelRuns: 6, toolCallRetentionDays: 90, dataAccessRetentionDays: 365, confluenceSite: "https://example.atlassian.net", confluenceEmail: "me@example.test", sqlLocalMemoryMb: 8192, mcpIdleMinutes: 5, alwaysHiddenTypes: ["server-names", "hostnames", "real-names", "secrets", "addresses"] });
  });

  it("lets a saved value win over .env", () => {
    const values = effectiveOperations({ ...NO_OPERATIONS_SAVED, maxParallelRuns: 2, confluenceEmail: "saved@example.test" }, { RUNNER_MAX_PARALLEL_RUNS: "3", CONFLUENCE_EMAIL: "env@example.test" });

    assert.deepEqual([values.maxParallelRuns, values.confluenceEmail], [2, "saved@example.test"]);
  });
});

describe("operations.saveSettings", () => {
  it("saves only the fields given and keeps the others", async () => {
    const store = new Map<string, unknown>([["operations", { ...NO_OPERATIONS_SAVED, mcpIdleMinutes: 10 }]]);

    const result = await runCommand(saveOperationsSettingsCommand, contextOf(store), { maxParallelRuns: 2 });

    assert.equal(result.ok, true);
    assert.deepEqual(store.get("operations"), { ...NO_OPERATIONS_SAVED, mcpIdleMinutes: 10, maxParallelRuns: 2 });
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

  it("refuses a Confluence site that is not a trusted https address, and trims the trailing slashes of one that is", async () => {
    const store = new Map<string, unknown>();

    const plain = await runCommand(saveOperationsSettingsCommand, contextOf(store), { confluenceSite: "http://example.atlassian.net" });
    const withLogin = await runCommand(saveOperationsSettingsCommand, contextOf(store), { confluenceSite: "https://user:secret@example.atlassian.net" });
    const good = await runCommand(saveOperationsSettingsCommand, contextOf(store), { confluenceSite: "https://example.atlassian.net//" });

    assert.deepEqual([plain.ok, withLogin.ok, good.ok], [false, false, true]);
    assert.equal((store.get("operations") as { confluenceSite: string }).confluenceSite, "https://example.atlassian.net");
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

describe("confluenceAccessOf", () => {
  const status = { email: "env@example.test", site: "https://env.atlassian.net", tokenSet: true };

  it("is ready with the .env defaults and a token", () => {
    assert.deepEqual(confluenceAccessOf(status, NO_OPERATIONS_SAVED), { email: "env@example.test", site: "https://env.atlassian.net", tokenSet: true, ready: true });
  });

  it("puts what Settings saved over the .env defaults, with no restart", () => {
    const access = confluenceAccessOf({ email: null, tokenSet: true }, { ...NO_OPERATIONS_SAVED, confluenceEmail: "me@example.test", confluenceSite: "https://saved.atlassian.net" });

    assert.deepEqual([access.email, access.site, access.ready], ["me@example.test", "https://saved.atlassian.net", true]);
  });

  it("is not ready without the API token, which only .env holds", () => {
    assert.equal(confluenceAccessOf({ ...status, tokenSet: false }, NO_OPERATIONS_SAVED).ready, false);
    assert.equal(confluenceAccessOf({ email: "old@example.test" }, NO_OPERATIONS_SAVED).ready, false);
    assert.equal(confluenceAccessOf(null, NO_OPERATIONS_SAVED).ready, false);
  });

  it("is not ready with a site that is not https", () => {
    assert.equal(confluenceAccessOf(status, { ...NO_OPERATIONS_SAVED, confluenceSite: "http://example.atlassian.net" }).ready, false);
  });
});
