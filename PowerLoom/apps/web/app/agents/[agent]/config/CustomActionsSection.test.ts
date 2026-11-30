import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { CustomActionRow } from "@/models/CustomActionRow";
import type { CustomActionVault } from "@/models/CustomActionVault";
import { CustomActionsSection } from "./CustomActionsSection";

// The section's JSX compiles to React.createElement under tsx, which expects React in scope.
(globalThis as { React?: unknown }).React = React;

function row(changes: Partial<CustomActionRow> = {}): CustomActionRow {
  const listed = {
    name: "sync-orders", version: "2.1.0", description: "Syncs the orders.", effect: "write" as const, needsPersonYes: true,
    declares: { reads: ["pbi.list"], writes: ["vault.capture"], hosts: ["api.example.com"], secrets: ["orders-key"] },
  };

  return { key: "action:work/sync-orders", name: "sync-orders", state: "off", declaration: "shown", listed, ...changes };
}

function render(vaults: CustomActionVault[]): string {
  return renderToStaticMarkup(createElement(CustomActionsSection, { vaults }));
}

function vault(rows: CustomActionRow[], errors: CustomActionVault["errors"] = []): CustomActionVault {
  return { vault: "work", loadedAgo: "5m", rows, errors };
}

describe("the Config form's Custom actions section", () => {
  it("shows each action's description, version, effect, reads, writes, hosts, secrets and need of a person's yes before its switch, off", () => {
    const html = render([vault([row()])]);

    for (const text of ["work", "loaded 5m ago", "sync-orders", "2.1.0", "Syncs the orders.", "write, needs a person&#x27;s yes", "pbi.list", "vault.capture", "api.example.com", "orders-key", "Chats and agent runs. Each call waits for your yes"]) {
      assert.ok(html.includes(text), text);
    }

    assert.doesNotMatch(html, /chats only/i);

    assert.match(html, /<input type="hidden" name="actionKey" value="action:work\/sync-orders"\/><input type="hidden" name="actionDeclaration:action:work\/sync-orders" value="shown"\/>/);
    assert.match(html, /<input type="checkbox" name="actionGrant" value="action:work\/sync-orders"\/>/);
    assert.doesNotMatch(html, /changed since granted/);
  });

  it("switches a grant in force on", () => {
    assert.match(render([vault([row({ state: "granted" })])]), /name="actionGrant" checked="" value="action:work\/sync-orders"|name="actionGrant" value="action:work\/sync-orders" checked=""/);
  });

  it("says changed since granted and leaves the switch off for a suspended grant", () => {
    const html = render([vault([row({ state: "changed" })])]);

    assert.match(html, /changed since granted/);
    assert.match(html, /Not offered: what it declares changed/);
    assert.doesNotMatch(html, /checked=""/);
  });

  it("keeps a switch for a grant whose action isn't loaded", () => {
    const html = render([vault([row({ state: "granted", listed: null })])]);

    assert.match(html, /Granted, but not loaded now/);
    assert.match(html, /checked=""/);
  });

  it("shows build errors", () => {
    const html = render([vault([], [{ name: "broken", error: "The folder has no action.json." }])]);

    assert.match(html, /<b>broken<\/b> couldn&#x27;t be built: <!-- -->The folder has no action\.json\.|<b>broken<\/b> couldn&#x27;t be built: The folder has no action\.json\./);
  });

  it("says why it is empty when no vault's actions are loaded", () => {
    assert.match(render([]), /No vault&#x27;s actions are loaded/);
  });
});
