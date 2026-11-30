import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const css = readFileSync(new URL("./tasks.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

function declarationsOf(selector: string): string {
  const rule = [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)].find((match) => match[1].trim() === selector);

  assert.ok(rule, `${selector} has a rule`);

  return rule[2].replace(/\s+/g, " ").trim();
}

describe("a task schedule's row", () => {
  it("lets the last-run cell shrink and end in an ellipsis, so it never runs under the buttons", () => {
    const columns = declarationsOf(".item-row.schedule-row");
    const state = declarationsOf(".schedule-row .item-state");

    assert.match(columns, /grid-template-columns: [^;]*minmax\(0, 190px\) max-content;/);
    assert.match(state, /min-width: 0/);
    assert.match(state, /overflow: hidden/);
    assert.match(state, /text-overflow: ellipsis/);
  });

  it("lets the description under a schedule end in an ellipsis instead of being cut mid-word", () => {
    assert.match(declarationsOf(".schedule-row .item-title"), /grid-template-columns: minmax\(0, 1fr\)/);
  });

  it("gives the buttons a space of their own that does not shrink", () => {
    const actions = declarationsOf(".schedule-row .actions");

    assert.match(actions, /flex: none/);
    assert.match(actions, /justify-self: end/);
  });
});
