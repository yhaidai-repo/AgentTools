import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { VaultsSection } from "./VaultsSection";

// The section's JSX compiles to React.createElement under tsx, which expects React in scope.
(globalThis as { React?: unknown }).React = React;

function render(vaults: string[], access: Record<string, string[]> = {}): string {
  return renderToStaticMarkup(createElement(VaultsSection, { vaults, access }));
}

describe("the Chat agent's Vaults section", () => {
  it("names each vault with a switch per other vault, the allowed ones on", () => {
    const html = render(["personal-projects", "work-projects"], { "work-projects": ["personal-projects"] });

    assert.match(html, /<h3>Vaults/);
    assert.match(html, /Chats in <!-- -->work-projects|Chats in work-projects/);
    assert.match(html, /<input type="hidden" name="vaultAccessVault" value="work-projects"\/>/);
    assert.match(html, /name="vaultAccess:work-projects" checked="" value="personal-projects"|name="vaultAccess:work-projects" value="personal-projects" checked=""/);
    assert.match(html, /<input type="checkbox" name="vaultAccess:personal-projects" value="work-projects"\/>/);
    assert.doesNotMatch(html, /name="vaultAccess:work-projects"[^>]*value="work-projects"/);
  });

  it("says a chat uses the one vault when only one is active, with no switch", () => {
    const html = render(["work-projects"]);

    assert.match(html, /Only one vault is active/);
    assert.doesNotMatch(html, /type="checkbox"/);
  });
});
