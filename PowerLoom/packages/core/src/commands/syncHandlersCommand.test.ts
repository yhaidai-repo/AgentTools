import { vault } from "@powerloom/db";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CommandContext } from "../models/CommandContext";
import { readSyncHandlers } from "../syncHandlers";
import { runCommand } from "./runCommand";
import { saveSyncHandlersCommand } from "./saveSyncHandlersCommand";

// The key a `where(eq(config.key, key))` asks for: the string parameter in the condition.
function keyOf(condition: { queryChunks: unknown[] }): string {
  return (condition.queryChunks.find((chunk) => typeof (chunk as { value?: unknown }).value === "string") as { value: string }).value;
}

// The config table as one key → value map, and one vault, "docs".
function dbOf(store: Map<string, unknown>) {
  return {
    select: () => ({
      from: (table: unknown) => ({
        where: async (condition: { queryChunks: unknown[] }) => (table === vault ? [{ name: "docs", features: {} }] : store.has(keyOf(condition)) ? [{ value: store.get(keyOf(condition)) }] : []),
      }),
    }),
    insert: () => ({ values: (row: { key: string; value: unknown }) => ({ onConflictDoUpdate: async () => { store.set(row.key, row.value); } }) }),
  };
}

const contextOf = (store: Map<string, unknown>) => ({ db: dbOf(store) }) as unknown as CommandContext;

describe("sync.saveHandlers", () => {
  it("is handled by Management until a vault chooses, and each sync is chosen on its own", async () => {
    const store = new Map<string, unknown>();

    assert.deepEqual(await readSyncHandlers(contextOf(store).db, "docs"), { ado: "management", pr: "management" });

    const result = await runCommand(saveSyncHandlersCommand, contextOf(store), { vault: "docs", pr: "flow" });

    assert.deepEqual(result, { ok: true, value: { ado: "management", pr: "flow" } });
    assert.equal(store.get("vault:docs:syncHandler:pr"), "flow");
    assert.equal(store.has("vault:docs:syncHandler:ado"), false);
  });

  it("refuses a handler that is neither management nor flow before saving anything", async () => {
    const store = new Map<string, unknown>();
    const refused = await runCommand(saveSyncHandlersCommand, contextOf(store), { vault: "docs", ado: "mail" as "flow" });

    assert.equal(refused.ok, false);
    assert.equal(store.size, 0);
  });

  it("ignores a stored word it does not know, as the backend does", async () => {
    const store = new Map<string, unknown>([["vault:docs:syncHandler:ado", "everyone"], ["vault:docs:syncHandler:pr", "flow"]]);

    assert.deepEqual(await readSyncHandlers(contextOf(store).db, "docs"), { ado: "management", pr: "flow" });
  });
});
