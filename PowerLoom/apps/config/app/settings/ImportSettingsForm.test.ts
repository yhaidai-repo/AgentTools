import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ImportSettings } from "@powerloom/core";
import type { LinkJobValues, MailboxValues } from "@/lib/mailSettings";
import { ImportSettingsForm } from "./ImportSettingsForm";

Object.assign(globalThis, { React });

const SETTINGS = { cron: "*/10 * * * *", maxItemsPerRun: 50 } as unknown as ImportSettings;

const LINK_JOB = { mailboxId: "mbx-1", subjects: ["Backlog Refinement", "Sprint Planning"] };

const MAILBOXES = [{ id: "mbx-1", name: "Work", enabled: true, isConnected: true }] as MailboxValues[];

function render(hasAdo: boolean, linkJob: LinkJobValues | null = LINK_JOB, mailboxes: MailboxValues[] | null = MAILBOXES): string {
  return renderToStaticMarkup(createElement(ImportSettingsForm, { enabled: true, settings: SETTINGS, status: null, trusted: null, hasAdo, linkJob, mailboxes }));
}

describe("the Mail sync card", () => {
  it("shows in a vault without Azure DevOps, with its schedule and cap and no word of PBIs or the Backlog", () => {
    const html = render(false);

    assert.match(html, /Mail sync/);
    assert.match(html, /New mail flows start/);
    assert.match(html, /name="maxItemsPerRun"/);
    assert.match(html, /Results show in Flow \(New mail executions\) and on Tasks/);
    assert.doesNotMatch(html, /PBI|Backlog|Azure DevOps|name="mailboxId"|name="subjects"/);
  });

  it("says that linked PBIs are synced, and where the results show, in a vault with it", () => {
    const html = render(true);

    assert.match(html, /New mail flows start, and the mails matching the subjects below are synced as PBIs/);
    assert.match(html, /Results show in Flow .*on Tasks.*linked PBIs on the Backlog/);
  });

  it("holds one form with both parts in a vault with Azure DevOps: the schedule, the mailbox and the subjects", () => {
    const html = render(true);

    assert.equal(html.match(/<form/g)?.length, 1);
    assert.equal(html.match(/<button type="submit"/g)?.length, 1);
    assert.match(html, /New mail flows start, and the mails matching the subjects below are synced as PBIs/);
    assert.match(html, /name="cron"|Schedule/);
    assert.match(html, /<select[^>]*name="mailboxId"/);
    assert.match(html, /<option value="mbx-1" selected="">Work<\/option>/);
    assert.match(html, />Backlog Refinement\nSprint Planning<\/textarea>/);
  });

  it("shows no PBI fields, and sends none, while PowerLoom can't read the link job, but keeps the rest saveable", () => {
    for (const html of [render(true, null), render(true, LINK_JOB, null)]) {
      assert.match(html, /PBIs linked in mails: unknown/);
      assert.doesNotMatch(html, /name="mailboxId"|name="subjects"/);
      assert.doesNotMatch(html, /<button type="submit" disabled/);
    }
  });
});
