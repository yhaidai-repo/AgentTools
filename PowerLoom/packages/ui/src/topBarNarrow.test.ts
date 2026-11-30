import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const css = readFileSync(new URL("./app-shell.css", import.meta.url), "utf8");

function narrowBlock(): string {
  const start = css.indexOf("@media (max-width: 1040px)");

  assert.ok(start >= 0, "the top bar has a narrow-window rule");

  return css.slice(start);
}

function ruleOf(block: string, selector: string): string {
  const match = new RegExp(`${selector.replace(".", "\\.")}\\s*\\{([^}]*)\\}`).exec(block);

  assert.ok(match, `${selector} has a narrow-window rule`);

  return match[1];
}

describe("the top bar in a narrow window", () => {
  it("wraps the page links onto their own row instead of scrolling them out of sight", () => {
    const nav = ruleOf(narrowBlock(), ".bar-nav");

    assert.match(nav, /flex-wrap:\s*wrap/);
    assert.match(nav, /overflow:\s*visible/);
    assert.match(nav, /flex:\s*1 1 100%/);
  });

  it("lets the bar itself wrap and fill the window", () => {
    const bar = ruleOf(narrowBlock(), ".bar");

    assert.match(bar, /flex-wrap:\s*wrap/);
    assert.match(bar, /width:\s*100%/);
  });

  it("keeps the vault switch on the first row, before the links", () => {
    const block = narrowBlock();

    assert.match(ruleOf(block, ".bar-vault"), /order:\s*2/);
    assert.match(ruleOf(block, ".bar-nav"), /order:\s*3/);
  });

  it("still scrolls (never hides) the links in a wide window", () => {
    assert.match(css, /\.bar-nav\s*\{[^}]*overflow-x:\s*auto/);
  });
});
