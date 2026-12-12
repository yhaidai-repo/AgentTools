import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { AdoSettings } from "@powerloom/core/src/models/AdoSettings";
import { AdoTab } from "./AdoTab";
import { ACTIONS, ADO, hrefsOf, pageDataOf } from "./pbiPageFixture";

Object.assign(globalThis, { React });

function render(ado: AdoSettings | null): string {
  return renderToStaticMarkup(createElement(AdoTab, { detail: pageDataOf({ ado }).detail, ado, hrefs: hrefsOf("/web"), actions: ACTIONS, accept: "*" }));
}

describe("the PBI's Azure DevOps tab", () => {
  it("says what is empty in Azure DevOps and shows its extra fields in a vault that has it", () => {
    const html = render(ADO);

    assert.match(html, /Empty in Azure DevOps\./);
    assert.match(html, /More from Azure DevOps/);
  });

  it("says nothing of Azure DevOps in a vault without it", () => {
    const html = render(null);

    assert.doesNotMatch(html, /Azure DevOps/);
    assert.match(html, /Description/);
    assert.match(html, /Attachments/);
  });
});
