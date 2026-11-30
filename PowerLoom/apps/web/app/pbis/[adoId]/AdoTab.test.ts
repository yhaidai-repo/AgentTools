import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { AdoSettings } from "@powerloom/core";
import type { PbiDetail } from "@/lib/pbiDetail";
import { AdoTab } from "./AdoTab";

Object.assign(globalThis, { React });

const ADO: AdoSettings = { enabled: true, orgUrl: "https://dev.azure.com/org", project: "proj", team: "team", user: "me@example.com", pat: "token" };

const DETAIL = {
  pbi: { adoId: 7, vault: "demo", source: "ado", descriptionMd: null, acceptanceCriteriaMd: null, extraFieldsMd: "Area path: proj", confluencePages: [] },
  children: [],
  attachments: [],
} as unknown as PbiDetail;

function render(ado: AdoSettings | null): string {
  return renderToStaticMarkup(createElement(AdoTab, { detail: DETAIL, ado }));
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
