import assert from "node:assert/strict";
import { it } from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { MailboxValues } from "@/lib/mailSettings";
import { ImportStatus } from "./ImportStatus";

function mailbox(changes: Partial<MailboxValues>): MailboxValues {
  return { id: "mbx-1", name: "Work", kind: "imap", enabled: true, folder: "", account: "pat", isConnected: true, imapHost: "imap.example.com", imapPort: 993, imapSsl: true, imapUser: "pat", hasImapPassword: true, smtpHost: "", smtpPort: 465, smtpSecurity: "tls", canSend: false, dmarcAuthservId: "", lastRunAt: new Date().toISOString(), lastError: null, lastHandled: 0, lastFailed: 0, parked: 0, ...changes };
}

function render(mailboxes: MailboxValues[] | null): string {
  // Match the isolated JSX runner's React binding without changing Next's component compilation.
  const previous = Reflect.get(globalThis, "React");
  Reflect.set(globalThis, "React", React);
  try {
    return renderToStaticMarkup(createElement(ImportStatus, { mailboxes }));
  } finally {
    if (previous === undefined) Reflect.deleteProperty(globalThis, "React");
    else Reflect.set(globalThis, "React", previous);
  }
}

it("lists the connected mailboxes and nothing else: no row for a source that is gone", () => {
  const html = render([mailbox({ name: "Work" }), mailbox({ id: "mbx-2", name: "Home", kind: "gmail" })]);

  assert.match(html, /Work/);
  assert.match(html, /Home/);
  assert.equal(html.match(/class="source-row"/g)?.length, 2);
  assert.doesNotMatch(html, /outlook|inbox|is the source still running/);
});

it("shows a healthy mailbox with a green dot and when it was read, a failing one with an amber dot and its error", () => {
  const healthy = render([mailbox({})]);
  const failing = render([mailbox({ lastError: "The IMAP server refused the connection" })]);

  assert.match(healthy, /dot ok/);
  assert.match(healthy, /synced/);
  assert.match(failing, /dot warn/);
  assert.match(failing, /The IMAP server refused the connection/);
});

it("marks a mailbox that gave up on mails or is not connected amber and says how many", () => {
  assert.match(render([mailbox({ parked: 2 })]), /dot warn[\s\S]*2 parked/);
  assert.match(render([mailbox({ isConnected: false })]), /dot warn[\s\S]*Not connected/);
});

it("asks to connect a mailbox when there is none, and says so when PowerLoom can't be read", () => {
  assert.match(render([]), /No mailbox connected: add one in <a href="\/integrations">Integrations<\/a> \(IMAP, Microsoft or Google\)\./);
  assert.match(render(null), /isn&#x27;t reachable/);
});
