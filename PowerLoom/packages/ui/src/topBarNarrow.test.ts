import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const css = readFileSync(new URL("./app-shell.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

// The declarations of every rule that starts with `prefix`, keyed by the rest of the selector (the part after the prefix).
function rulesStartingWith(source: string, prefix: string): Map<string, string> {
  const rules = new Map<string, string>();

  for (const match of source.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    const selector = match[1].trim();

    if (selector.startsWith(prefix)) {
      rules.set(selector.slice(prefix.length).trim(), match[2].replace(/\s+/g, " ").trim());
    }
  }

  return rules;
}

function fallbackBlock(): string {
  const start = css.indexOf("@media (max-width: 1000px)");

  assert.ok(start >= 0, "the top bar has a no-script narrow-window rule");

  return css.slice(start + "@media (max-width: 1000px) {".length);
}

const measured = () => rulesStartingWith(css.slice(0, css.indexOf("@media (max-width: 1000px)")), '.bar[data-fit="wrapped"]');
const unmeasured = () => rulesStartingWith(fallbackBlock(), ".bar:not([data-fit])");

describe("the top bar when its links don't fit", () => {
  it("wraps the page links onto their own row instead of scrolling them out of sight", () => {
    const nav = measured().get(".bar-nav") ?? "";

    assert.match(nav, /flex-wrap: wrap/);
    assert.match(nav, /overflow: visible/);
    assert.match(nav, /flex: 1 1 100%/);
  });

  it("lets the bar itself wrap and fill the window", () => {
    const bar = measured().get("") ?? "";

    assert.match(bar, /flex-wrap: wrap/);
    assert.match(bar, /width: 100%/);
  });

  it("keeps the vault switch on the first row, before the links", () => {
    assert.match(measured().get(".bar-vault") ?? "", /order: 2/);
    assert.match(measured().get(".bar-nav") ?? "", /order: 3/);
  });

  it("is the same layout as the unmeasured bar in a window under 1000px", () => {
    assert.ok(measured().size >= 5);
    assert.deepEqual([...unmeasured()], [...measured()]);
  });

  it("scrolls (never hides) the links of a bar that fits", () => {
    assert.match(css, /\.bar-nav\s*\{[^}]*overflow-x:\s*auto/);
  });

  it("keeps the links close together, so the longest menu fits one row at 1280px", () => {
    assert.match(css, /\.bar-nav a\s*\{[^}]*padding:\s*6px 10px/);
  });

  it("cuts a long vault name short", () => {
    const names = readFileSync(new URL("./vault-switch.css", import.meta.url), "utf8");

    assert.match(names, /\.vault-name\s*\{[^}]*max-width:\s*140px[^}]*text-overflow:\s*ellipsis/);
  });

  it("fades scrolled content out behind the bar and scrolls anchored content to just under it", () => {
    assert.match(css, /\.bar-wrap::before\s*\{[^}]*linear-gradient\(var\(--bg\)/);
    assert.match(css, /html\s*\{[^}]*scroll-padding-top:\s*var\(--bar-bottom/);
  });

  it("leaves Flow's canvas, which floats behind the bar on purpose, without that backdrop", () => {
    assert.match(css, /body:has\(\.workspace\) \.bar-wrap::before\s*\{[^}]*display:\s*none/);
  });
});
