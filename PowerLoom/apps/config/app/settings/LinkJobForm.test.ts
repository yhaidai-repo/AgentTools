import assert from "node:assert/strict";
import { it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { LinkJobValues, MailboxValues } from "@/lib/mailSettings";
import { LinkJobForm } from "./LinkJobForm";

const REMOVED = /The chosen mailbox was removed: the job is off until you choose one\./;

const IDLE = /The job does nothing until the chosen mailbox is enabled and connected\./;

const mailboxes = [mailbox("mbx-1", "Work"), mailbox("mbx-2", "Home")];

function mailbox(id: string, name: string, changes: Partial<MailboxValues> = {}): MailboxValues {
  return { id, name, enabled: true, isConnected: true, ...changes } as MailboxValues;
}

function render(linkJob: LinkJobValues | null, listed: MailboxValues[] | null = mailboxes): string {
  // Match the isolated JSX runner's React binding without changing Next's component compilation.
  const previous = Reflect.get(globalThis, "React");

  Reflect.set(globalThis, "React", React);

  try {
    return renderToStaticMarkup(createElement(LinkJobForm, { linkJob, mailboxes: listed }));
  } finally {
    if (previous === undefined) {
      Reflect.deleteProperty(globalThis, "React");
    } else {
      Reflect.set(globalThis, "React", previous);
    }
  }
}

it("offers Off and the vault's mailboxes, the chosen one selected, and the subjects one per line", () => {
  const html = render({ mailboxId: "mbx-2", subjects: ["Backlog Refinement", "Sprint Planning"] });

  assert.match(html, /PBIs from meeting mails/);
  assert.match(html, /<option value="">Off<\/option><option value="mbx-1">Work<\/option><option value="mbx-2" selected="">Home<\/option>/);
  assert.match(html, />Backlog Refinement\nSprint Planning<\/textarea>/);
  assert.doesNotMatch(html, REMOVED);
  assert.doesNotMatch(html, IDLE);
});

it("says the job does nothing while the chosen mailbox is turned off or not connected, and keeps it chosen", () => {
  for (const changes of [{ enabled: false }, { isConnected: false }]) {
    const html = render({ mailboxId: "mbx-1", subjects: ["Grooming"] }, [mailbox("mbx-1", "Work", changes)]);

    assert.match(html, IDLE);
    assert.match(html, /<option value="mbx-1" selected="">Work<\/option>/);
    assert.doesNotMatch(html, REMOVED);
  }
});

it("shows Off with no warning while no mailbox is chosen", () => {
  const html = render({ mailboxId: null, subjects: [] });

  assert.match(html, /<option value="" selected="">Off<\/option>/);
  assert.doesNotMatch(html, REMOVED);
  assert.doesNotMatch(html, IDLE);
});

it("says the job is off when the chosen mailbox was removed, and shows Off", () => {
  const html = render({ mailboxId: "mbx-9", subjects: ["Grooming"] });

  assert.match(html, REMOVED);
  assert.match(html, /<option value="" selected="">Off<\/option>/);
});

it("shows no fields and can't be saved while PowerLoom can't be read", () => {
  for (const html of [render(null), render({ mailboxId: null, subjects: [] }, null)]) {
    assert.match(html, /isn&#x27;t reachable/);
    assert.match(html, /<button type="submit" disabled="">/);
    assert.doesNotMatch(html, /<select/);
  }
});
