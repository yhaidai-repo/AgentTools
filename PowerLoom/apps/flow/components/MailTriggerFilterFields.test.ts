import assert from "node:assert/strict";
import { describe, it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { MailboxChoice } from "@/models/MailboxChoice";
import type { PipelineActions } from "@/models/PipelineActions";
import { MailTriggerFilterFields } from "./MailTriggerFilterFields";
import { PipelineContext } from "./PipelineContext";

// The components are JSX; tsx compiles it to React.createElement, so React is in scope when they render.
Object.assign(globalThis, { React });

const mailboxes: MailboxChoice[] = [{ id: "mbx-1", name: "Work" }, { id: "mbx-2", name: "Home" }];

function fields(filter: Parameters<typeof MailTriggerFilterFields>[0]["filter"], connected: readonly MailboxChoice[] | null = mailboxes, disabled = false): string {
  const context = { views: new Map(), actions: {} as PipelineActions, agentColors: [], pausedAgents: new Set<string>(), mailboxes: connected, integrations: { ado: false, github: false }, scheduleZone: "UTC" };

  return renderToStaticMarkup(createElement(PipelineContext.Provider, { value: context }, createElement(MailTriggerFilterFields, { filter, disabled, onChange: () => undefined })));
}

describe("the New mail filter in the trigger's menu", () => {
  it("offers any mailbox and each connected one, and shows the saved sender, subject and DMARC choice", () => {
    const html = fields({ mailbox: "mbx-2", sender: "vendor.test", subject: "invoice", requireDmarcPass: true });

    assert.match(html, /<option value="">Any mailbox<\/option><option value="mbx-1">Work<\/option><option value="mbx-2" selected="">Home<\/option>/);
    assert.match(html, /value="vendor\.test"/);
    assert.match(html, /value="invoice"/);
    assert.match(html, /type="checkbox" checked=""/);
  });

  it("gives every field an accessible name", () => {
    const html = fields(null);

    for (const name of ["Mailbox", "Sender", "Subject contains"]) {
      assert.match(html, new RegExp(`aria-label="${name}"`));
    }
  });

  it("starts empty for a new filter", () => {
    const html = fields(null);

    assert.match(html, /<option value="" selected="">Any mailbox<\/option>/);
    assert.doesNotMatch(html, /type="checkbox" checked=""/);
  });

  it("keeps a removed mailbox visible as Removed mailbox instead of falling back to any", () => {
    assert.match(fields({ mailbox: "mbx-9", sender: "vendor.test" }), /<option value="mbx-9" selected="">Removed mailbox<\/option>/);
  });

  it("says a sender or a subject is needed until one is typed, before any save", () => {
    assert.match(fields(null), /<p class="mail-filter-hint">Needs a sender or a subject\.<\/p>/);
    assert.match(fields({ mailbox: "mbx-1" }), /mail-filter-hint/);
    assert.doesNotMatch(fields({ sender: "vendor.test" }), /mail-filter-hint/);
    assert.doesNotMatch(fields({ subject: "invoice" }), /mail-filter-hint/);
  });

  it("disables its fields while the flow saves, and renders without mailboxes when they could not be read", () => {
    assert.equal(fields({ sender: "vendor.test" }, mailboxes, true).match(/disabled=""/g)?.length, 4);
    assert.match(fields({ sender: "vendor.test" }, null), /<select aria-label="Mailbox"><option value="" selected="">Any mailbox<\/option><\/select>/);
  });
});
