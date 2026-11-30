import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PbiTabs, pbiTabsOf } from "./PbiTabs";

Object.assign(globalThis, { React });

function render(hasAdo: boolean): string {
  return renderToStaticMarkup(createElement(PbiTabs, { adoId: 7, active: "agents", waiting: 0, hasAdo }));
}

describe("the PBI page's tabs", () => {
  it("names the second tab Azure DevOps in a vault that has it", () => {
    assert.match(render(true), />Azure DevOps</);
    assert.deepEqual(pbiTabsOf(true).map((tab) => tab.label), ["Agents", "Azure DevOps", "My notes"]);
  });

  it("names it Details, without a word of Azure DevOps, in a vault without it, keeping its address", () => {
    const html = render(false);

    assert.doesNotMatch(html, /Azure DevOps/);
    assert.match(html, /href="\/pbis\/7\?tab=ado">Details</);
    assert.deepEqual(pbiTabsOf(false).map((tab) => tab.key), ["agents", "ado", "notes"]);
  });
});
