import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AgentCapabilities } from "@agenttools/config";
import { declarationOf, withActionGrantChoices, type ListedUserAction, type VaultActionListing } from "@powerloom/core";
import { actionGrantChoices } from "./actionGrantForm";
import { customActionVaults } from "./customActions";

const ACTION: ListedUserAction = {
  name: "echo", version: "1.0.0", description: "Echoes.", effect: "read", needsPersonYes: false,
  declares: { reads: ["skill.list"], writes: [], hosts: ["api.example.com"], secrets: [] },
};
const NONE: AgentCapabilities = { webAccess: false, integrations: {} };
const NOW = new Date("2026-11-27T12:00:00Z");

function listing(actions: ListedUserAction[], changes: Partial<VaultActionListing> = {}): VaultActionListing {
  return { vault: "work", loadedAt: "2026-11-27T09:00:00Z", actions, errors: [], ...changes };
}

// The form as the browser posts it: each shown action's key and declaration, and the keys of the switches left on.
function posted(capabilities: AgentCapabilities, listings: VaultActionListing[], on: string[]): AgentCapabilities {
  const form = new FormData();

  for (const row of customActionVaults(listings, capabilities, NOW).flatMap((vault) => vault.rows)) {
    form.append("actionKey", row.key);
    form.append(`actionDeclaration:${row.key}`, row.declaration);
  }

  on.forEach((key) => form.append("actionGrant", key));

  return withActionGrantChoices(capabilities, actionGrantChoices(form));
}

function stateOf(capabilities: AgentCapabilities, listings: VaultActionListing[]): string[] {
  return customActionVaults(listings, capabilities, NOW).flatMap((vault) => vault.rows.map((row) => `${row.key} ${row.state}${row.listed ? "" : " not loaded"}`));
}

describe("the Config form's grants of user actions", () => {
  const loaded = [listing([ACTION])];
  const changed = [listing([{ ...ACTION, declares: { ...ACTION.declares, hosts: ["other.example.com"] } }])];

  it("grants an action switched on, and takes the grant away when it is switched off", () => {
    const granted = posted(NONE, loaded, ["action:work/echo"]);
    const revoked = posted(granted, loaded, []);

    assert.deepEqual(stateOf(NONE, loaded), ["action:work/echo off"]);
    assert.deepEqual(granted, { webAccess: false, integrations: { "action:work/echo": true }, actionGrants: { "action:work/echo": declarationOf(ACTION) } });
    assert.deepEqual(stateOf(granted, loaded), ["action:work/echo granted"]);
    assert.deepEqual([revoked.integrations, revoked.actionGrants], [{}, {}]);
  });

  it("grants a changed declaration only when the suspended switch is switched on", () => {
    const granted = posted(NONE, loaded, ["action:work/echo"]);

    const regranted = posted(granted, changed, ["action:work/echo"]);

    assert.deepEqual(stateOf(granted, changed), ["action:work/echo changed"]);
    assert.deepEqual(stateOf(regranted, changed), ["action:work/echo granted"]);
  });

  it("takes a suspended grant away when it is saved off, so it doesn't come back when the declaration is reverted", () => {
    const granted = posted(NONE, loaded, ["action:work/echo"]);

    const saved = posted(granted, changed, []);

    assert.deepEqual(stateOf(granted, changed), ["action:work/echo changed"]);
    assert.deepEqual([saved.integrations, saved.actionGrants], [{}, {}]);
    assert.deepEqual(stateOf(saved, loaded), ["action:work/echo off"]);
  });

  it("leaves an agent that was granted nothing as it is when every switch stays off", () => {
    assert.deepEqual(posted(NONE, loaded, []), NONE);
  });

  it("shows a grant whose action isn't loaded, keeps it while left on and takes it away when switched off", () => {
    const granted = posted(NONE, loaded, ["action:work/echo"]);
    const gone = [listing([])];

    assert.deepEqual(stateOf(granted, gone), ["action:work/echo granted not loaded"]);
    assert.deepEqual(posted(granted, gone, ["action:work/echo"]), granted);
    assert.deepEqual(posted(granted, gone, []).actionGrants, {});
  });

  it("groups by vault with the load's age and build errors, and leaves out a vault with nothing to show", () => {
    const listings = [listing([], { vault: "empty" }), listing([ACTION], { errors: [{ name: "broken", error: "No action.json." }] })];

    const vaults = customActionVaults(listings, NONE, NOW);

    assert.deepEqual(vaults.map((vault) => [vault.vault, vault.loadedAgo, vault.rows.length, vault.errors.length]), [["work", "3h", 1, 1]]);
  });
});
