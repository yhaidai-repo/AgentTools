import assert from "node:assert/strict";
import { it } from "node:test";
import type { AgentDefinition } from "@agenttools/config";
import { chatAgent } from "./chatAgentFixture";
import { saveChatVaultAccess } from "./saveChatVaultAccess";

function storeOf(first: AgentDefinition | null, conflicts = 0) {
  const state = { stored: first, saves: 0 };
  const store = {
    get: async () => (state.stored ? structuredClone(state.stored) : null),
    saveIfUnchanged: async (_current: AgentDefinition, next: AgentDefinition) => {
      state.saves++;

      if (state.saves <= conflicts) {
        state.stored = { ...state.stored!, limits: { ...state.stored!.limits, maxTurns: 99 } };

        return false;
      }

      state.stored = next;

      return true;
    },
  };

  return { state, store };
}

it("saves the other vaults of one vault on the Chat agent", async () => {
  const { state, store } = storeOf(chatAgent({ personal: ["work"] }));

  const saved = await saveChatVaultAccess(store, "work", ["personal"]);

  assert.deepEqual(saved, { ok: true, value: null });
  assert.deepEqual(state.stored?.capabilities.vaultAccess, { personal: ["work"], work: ["personal"] });
});

it("applies again on the agent's latest definition when another save came in between", async () => {
  const { state, store } = storeOf(chatAgent(), 1);

  const saved = await saveChatVaultAccess(store, "work", ["personal"]);

  assert.equal(saved.ok, true);
  assert.equal(state.saves, 2);
  assert.equal(state.stored?.limits.maxTurns, 99);
  assert.deepEqual(state.stored?.capabilities.vaultAccess, { work: ["personal"] });
});

it("gives up after repeated conflicts and says the Chat agent is missing when it is", async () => {
  const conflicting = storeOf(chatAgent(), 100);
  const missing = storeOf(null);

  assert.deepEqual(await saveChatVaultAccess(conflicting.store, "work", ["personal"]), { ok: false, error: "The Chat agent changed repeatedly while saving. Switch it again." });
  assert.equal(conflicting.state.saves, 8);
  assert.deepEqual(await saveChatVaultAccess(missing.store, "work", ["personal"]), { ok: false, error: "The Chat agent doesn't exist." });
});
