import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { SprintBugs } from "@/models/SprintBugs";
import { BugsSection } from "./BugsSection";

Object.assign(globalThis, { React });

const SPRINT = "proj\\Sprint 7";
const BUGS = [{ iterationPath: SPRINT, qa: 2, powerloom: 3, byReporter: { autotest: 3 } }] as unknown as SprintBugs[];

function render(hasAdo: boolean): string {
  return renderToStaticMarkup(createElement(BugsSection, { bugs: BUGS, chosen: SPRINT, hasAdo }));
}

describe("the Delivery tab's bugs", () => {
  it("counts the bugs QA filed in Azure DevOps, and the share PowerLoom found first, in a vault that has it", () => {
    const html = render(true);

    assert.match(html, /From QA/);
    assert.match(html, /filed in Azure DevOps/);
    assert.match(html, /Found by PowerLoom first/);
  });

  it("leaves QA, Azure DevOps and the share against them out of a vault without it", () => {
    const html = render(false);

    assert.doesNotMatch(html, /From QA|Azure DevOps|PowerLoom first|>QA</);
    assert.match(html, /Found by PowerLoom/);
  });
});
