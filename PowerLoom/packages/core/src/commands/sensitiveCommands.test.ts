import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CommandContext } from "../models/CommandContext";
import { readVaultSettingsView } from "../vaultSettingsView";
import { runCommand } from "./runCommand";
import { saveSensitiveSettingsCommand } from "./saveSensitiveSettingsCommand";

// The config table as one key → value map.
function contextOf(store: Map<string, unknown>): CommandContext {
  const db = {
    select: () => ({ from: () => ({ where: async () => [...store.entries()].map(([key, value]) => ({ key, value })) }) }),
    insert: () => ({ values: (row: { key: string; value: unknown }) => ({ onConflictDoUpdate: async () => { store.set(row.key, row.value); } }) }),
  };

  return { db } as unknown as CommandContext;
}

// A database where every query answers no rows.
function emptyDb() {
  const query: unknown = new Proxy(() => query, {
    get: (_target, property) => (property === "then" ? (resolve: (rows: unknown[]) => void) => resolve([]) : query),
    apply: () => query,
  });

  return query as CommandContext["db"];
}

describe("sensitive.saveSettings", () => {
  it("saves the types and replaces the saved list", async () => {
    const store = new Map<string, unknown>([["vault:docs:sensitive", { additionalTypes: ["phi"] }]]);

    const result = await runCommand(saveSensitiveSettingsCommand, contextOf(store), { vault: "docs", additionalTypes: [] });

    assert.deepEqual(result, { ok: true, value: { additionalTypes: [] } });
    assert.deepEqual(store.get("vault:docs:sensitive"), { additionalTypes: [] });
  });

  it("accepts a global type and does not store it", async () => {
    const store = new Map<string, unknown>();

    const result = await runCommand(saveSensitiveSettingsCommand, contextOf(store), { vault: "docs", additionalTypes: ["secrets", "phi", "phi"] });

    assert.deepEqual(result, { ok: true, value: { additionalTypes: ["phi"] } });
    assert.deepEqual(store.get("vault:docs:sensitive"), { additionalTypes: ["phi"] });
  });

  it("refuses an unknown type before touching the settings", async () => {
    const store = new Map<string, unknown>();

    const result = await runCommand(saveSensitiveSettingsCommand, contextOf(store), { vault: "docs", additionalTypes: ["passwords"] });

    assert.match(result.ok ? "" : result.error, /Unknown sensitive data type/);
    assert.equal(store.size, 0);
  });
});

describe("settings.get", () => {
  it("includes the sensitive types: the global ones and the vault's additions", async () => {
    const view = await readVaultSettingsView(emptyDb(), "docs");

    assert.deepEqual(view.sensitive, { globalTypes: ["server-names", "hostnames", "real-names", "secrets", "addresses"], additionalTypes: [] });
  });
});
