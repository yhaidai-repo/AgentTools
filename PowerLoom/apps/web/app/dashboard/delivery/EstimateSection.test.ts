import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { PbiEstimate } from "@/models/PbiEstimate";
import { EstimateSection } from "./EstimateSection";

Object.assign(globalThis, { React });

const ESTIMATES = [{ pbiId: 7, title: "Report", originalHours: 4, humanHours: 3, agentHours: 1, actualHours: 5, estimatedBy: null }] as unknown as PbiEstimate[];

function render(hasAdo: boolean): string {
  return renderToStaticMarkup(createElement(EstimateSection, { estimates: ESTIMATES, hasAdo }));
}

describe("the Delivery tab's estimate table", () => {
  it("says the Original Estimate is the one in ADO in a vault that has it", () => {
    assert.match(render(true), /Original Estimate in ADO/);
  });

  it("leaves ADO out of the Original column's tooltip in a vault without it", () => {
    const html = render(false);

    assert.doesNotMatch(html, /ADO/);
    assert.match(html, /title="Your Tasks&#x27; Original Estimate"/);
  });
});
