import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ChatVaultsForm } from "./ChatVaultsForm";

function render(others: string[], allowed: string[]): string {
  // Match the isolated JSX runner's React binding without changing Next's component compilation.
  const previous = Reflect.get(globalThis, "React");

  Reflect.set(globalThis, "React", React);

  try {
    return renderToStaticMarkup(createElement(ChatVaultsForm, { current: "work-projects", others, allowed }));
  } finally {
    if (previous === undefined) {
      Reflect.deleteProperty(globalThis, "React");
    } else {
      Reflect.set(globalThis, "React", previous);
    }
  }
}

describe("Configuration → Agents → Other vaults for chats", () => {
  it("explains itself once and has a switch per other vault, the allowed ones on, with no Save button", () => {
    const html = render(["personal-projects", "side"], ["personal-projects"]);

    assert.match(html, /<h3>Other vaults for chats<\/h3>/);
    assert.match(html, /Chats opened in work-projects can also use the vaults switched on here; agent runs always stay in their own vault\./);
    assert.match(html, /<input type="hidden" name="vault" value="work-projects"\/>/);
    assert.match(html, /name="allowedVault" value="personal-projects" checked=""|name="allowedVault" checked="" value="personal-projects"/);
    assert.match(html, /<input type="checkbox" name="allowedVault" value="side"\/>/);
    assert.doesNotMatch(html, /name="allowedVault"[^>]*value="work-projects"/);
    assert.doesNotMatch(html, /<button/);
  });

  it("says so in one line when only one vault is active, with no switch", () => {
    const html = render([], []);

    assert.match(html, /Only one vault is active, so chats use that one\./);
    assert.doesNotMatch(html, /type="checkbox"/);
  });
});
