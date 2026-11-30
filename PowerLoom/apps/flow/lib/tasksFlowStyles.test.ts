import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const css = readFileSync(new URL("../app/styles/tasks-flow.css", import.meta.url), "utf8");

// The body of the first rule whose selector is exactly `selector`.
function ruleOf(selector: string): string {
  const start = css.indexOf(`${selector} {`);

  assert.notEqual(start, -1, `no rule for ${selector}`);

  return css.slice(start, css.indexOf("}", start));
}

const gapOf = (rule: string) => /gap:\s*([^;]+);/.exec(rule)?.[1];

describe("the Tasks page's one grid", () => {
  it("lays the execution's header and its step rows on the same columns with the same gap, so their pills line up", () => {
    const head = ruleOf(".flow-tasks .task-block-head");
    const step = ruleOf(".flow-tasks .task-step");

    assert.match(head, /grid-template-columns: var\(--task-columns\)/);
    assert.match(step, /grid-template-columns: var\(--task-columns\)/);
    assert.equal(gapOf(head), gapOf(step));
  });

  it("keeps a status pill on one line, in a column wide enough for 'waits for you · 1 finding'", () => {
    const status = /--task-columns:\s*\d+px minmax\(0, 1fr\) minmax\(0, \d+px\) (\d+)px/.exec(css);

    assert.ok(Number(status?.[1]) >= 160);
    assert.match(css, /\.flow-tasks \.task-block-head > \.badge,\s*\.flow-tasks \.task-step > \.badge \{[^}]*white-space: nowrap/);
  });
});
