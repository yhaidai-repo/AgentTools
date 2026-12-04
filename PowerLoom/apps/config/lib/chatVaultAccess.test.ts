import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { chatAgent } from "./chatAgentFixture";
import { allowedVaultsOf, chosenVaults, otherVaults, withVaultAccess } from "./chatVaultAccess";

const ACTIVE = ["personal", "work", "side"];

function posted(vault: string, allowed: string[]): FormData {
  const form = new FormData();

  form.append("vault", vault);
  allowed.forEach((name) => form.append("allowedVault", name));

  return form;
}

describe("the other vaults of the selected vault", () => {
  it("are the active vaults besides it", () => {
    assert.deepEqual(otherVaults(ACTIVE, "work"), ["personal", "side"]);
  });

  it("show the ones switched on for it, and leave out a vault that is no longer active", () => {
    const agent = chatAgent({ work: ["personal", "removed"], personal: ["work"] });

    assert.deepEqual(allowedVaultsOf(agent, "work", ACTIVE), ["personal"]);
    assert.deepEqual(allowedVaultsOf(chatAgent(), "work", ACTIVE), []);
  });
});

describe("the vaults a form posted", () => {
  it("are the vault shown and the other vaults switched on", () => {
    assert.deepEqual(chosenVaults(posted("work", ["personal"]), ACTIVE), { ok: true, value: { vault: "work", allowed: ["personal"] } });
    assert.deepEqual(chosenVaults(posted("work", []), ACTIVE), { ok: true, value: { vault: "work", allowed: [] } });
  });

  it("are refused when the vault is not active", () => {
    assert.deepEqual(chosenVaults(posted("gone", []), ACTIVE), { ok: false, error: "Vault gone isn't active. Reload the page." });
    assert.deepEqual(chosenVaults(new FormData(), ACTIVE), { ok: false, error: "Vault (none) isn't active. Reload the page." });
  });

  it("are refused when a switch names the vault itself or a vault that is not active", () => {
    assert.deepEqual(chosenVaults(posted("work", ["work", "removed", "personal"]), ACTIVE), { ok: false, error: "Not an active vault besides work: work, removed. Reload the page." });
  });
});

describe("the Chat agent with the other vaults of one vault saved", () => {
  it("changes only that vault's entry and keeps every other vault's and every other field", () => {
    const agent = chatAgent({ personal: ["work"], work: ["personal"] });
    const saved = withVaultAccess(agent, "work", ["side"]);

    assert.deepEqual(saved.capabilities.vaultAccess, { personal: ["work"], work: ["side"] });
    assert.deepEqual({ ...saved, capabilities: { ...saved.capabilities, vaultAccess: undefined } }, { ...agent, capabilities: { ...agent.capabilities, vaultAccess: undefined } });
    assert.deepEqual(agent.capabilities.vaultAccess, { personal: ["work"], work: ["personal"] });
  });

  it("leaves a vault out when none is switched on, and starts the setting when there was none", () => {
    assert.deepEqual(withVaultAccess(chatAgent({ personal: ["work"], work: ["personal"] }), "work", []).capabilities.vaultAccess, { personal: ["work"] });
    assert.deepEqual(withVaultAccess(chatAgent(), "work", ["personal"]).capabilities.vaultAccess, { work: ["personal"] });
  });
});
