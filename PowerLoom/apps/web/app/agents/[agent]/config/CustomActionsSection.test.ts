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
  return renderToStaticMarkup(createElement(CustomActionsSection, { vaults })).replaceAll("<!-- -->", "");
}

function vault(rows: CustomActionRow[], errors: CustomActionVault["errors"] = []): CustomActionVault {
  return { vault: "work", loadedAgo: "5m", rows, errors };
}

describe("the Config form's Custom actions group", () => {
  it("lists each action as one line, its switch off, with name, version, effect and description", () => {
    const html = render([vault([row()])]);

    for (const text of ["work · loaded 5m ago", "sync-orders", "2.1.0", "write, asks you first", "Syncs the orders."]) {
      assert.ok(html.includes(text), text);
    }

    assert.match(html, /<input type="hidden" name="actionKey" value="action:work\/sync-orders"\/><input type="hidden" name="actionDeclaration:action:work\/sync-orders" value="shown"\/>/);
    assert.match(html, /<input type="checkbox" name="actionGrant" value="action:work\/sync-orders"\/>/);
    assert.doesNotMatch(html, /changed since granted/);
    assert.doesNotMatch(html, /<section/);
  });

  it("folds what the action declares under a closed Details", () => {
    const html = render([vault([row()])]);
    const details = /<details class="custom-details"><summary>Details<\/summary>(.*)<\/details>/.exec(html)?.[1] ?? "";

    for (const text of ["Reads", "pbi.list", "Writes", "vault.capture", "Hosts", "api.example.com", "Secrets", "orders-key", "Chats and agent runs. Each call waits for your yes"]) {
      assert.ok(details.includes(text), text);
    }

    assert.doesNotMatch(html, /<details[^>]* open/);
    assert.doesNotMatch(html.replace(details, ""), /pbi\.list|orders-key|api\.example\.com/);
  });

  it("calls a read that asks no yes just read, and leaves out who it is offered to", () => {
    const html = render([vault([row({ listed: { ...row().listed!, effect: "read", needsPersonYes: false } })])]);

    assert.ok(html.includes("2.1.0 · read"));
    assert.doesNotMatch(html, /Offered to/);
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
    assert.match(render([]), /No vault&#x27;s actions are loaded yet/);
  });
});
