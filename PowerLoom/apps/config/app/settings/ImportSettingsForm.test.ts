import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ImportSettings } from "@powerloom/core";
import { ImportSettingsForm } from "./ImportSettingsForm";

Object.assign(globalThis, { React });

const SETTINGS = { cron: "*/10 * * * *", maxItemsPerRun: 50 } as unknown as ImportSettings;

function render(hasAdo: boolean): string {
  return renderToStaticMarkup(createElement(ImportSettingsForm, { enabled: true, settings: SETTINGS, status: null, trusted: null, hasAdo }));
}

describe("the Mail sync card", () => {
  it("shows in a vault without Azure DevOps, with its schedule and cap and no word of PBIs or the Backlog", () => {
    const html = render(false);

    assert.match(html, /Mail sync/);
    assert.match(html, /New mail flows start/);
    assert.match(html, /name="maxItemsPerRun"/);
    assert.match(html, /Results show in Flow \(New mail executions\) and on Tasks/);
    assert.doesNotMatch(html, /PBI|Backlog/);
  });

  it("says that linked PBIs are synced, and where the results show, in a vault with it", () => {
    const html = render(true);

    assert.match(html, /PBIs linked in a mail are synced/);
    assert.match(html, /Results show in Flow .*on Tasks.*linked PBIs on the Backlog/);
  });
});
