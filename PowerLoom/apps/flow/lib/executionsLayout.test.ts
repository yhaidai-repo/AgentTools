import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const css = readFileSync(new URL("../app/styles/executions-cards.css", import.meta.url), "utf8");

describe("the Executions list", () => {
  it("is one column that may be narrower than an unfolded diagram, which scrolls in its own box", () => {
    assert.match(css, /\.execution-rows\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\)/);
    assert.match(css, /\.execution-item\s*\{[^}]*min-width:\s*0/);
    assert.match(css, /\.execution-diagram\s*\{[^}]*overflow-x:\s*auto/);
  });
});
