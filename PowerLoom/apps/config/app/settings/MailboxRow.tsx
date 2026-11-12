"use client";

import { useState, useTransition } from "react";
import { ResultLine, TimeAgo, confirmDialog } from "@powerloom/ui";
import type { ActionResult } from "@powerloom/ui";
import { isOAuthKind, mailKindLabel } from "@/lib/mailKinds";
import type { MailboxValues } from "@/lib/mailSettings";
import { disconnectMailboxAction, testMailboxAction } from "./mailActions";
import { MailboxForm } from "./MailboxForm";

// One connected mailbox: kind, account and folder, how its last sync went (when, the error, the mails parked after their attempts),
// Sign in for Gmail and Microsoft 365, Test and Disconnect; the folded form below changes the rest.
export function MailboxRow({ mailbox }: { mailbox: MailboxValues }) {
  const [isPending, startTransition] = useTransition();
  const [answer, setAnswer] = useState<ActionResult | null>(null);

  const test = () => startTransition(async () => setAnswer(await testMailboxAction(mailbox.id)));
  const disconnect = () => startTransition(async () => {
    if (await confirmDialog({ message: `Disconnect ${mailbox.name}? PowerLoom forgets its sign-in and sync position; the mailbox itself is not touched. Flows whose New mail filter names it will stop matching.`, confirmLabel: "Disconnect", isDanger: true })) {
      setAnswer(await disconnectMailboxAction(mailbox.id));
    }
  });

  return (
    <div className="resource-row mailbox-row">
      <span className="resource-name-text">{mailbox.name}</span>
      <span className="resource-target">{mailKindLabel(mailbox.kind)} · {mailbox.account || "not signed in"} · {mailbox.folder || "Inbox"}</span>
      <MailboxStatus mailbox={mailbox} />
      <span className="resource-actions">
        {isOAuthKind(mailbox.kind) && <SignInForm mailbox={mailbox} />}
        <button type="button" className="secondary small" disabled={isPending} onClick={test}>{isPending ? "…" : "Test"}</button>
        <button type="button" className="danger small" disabled={isPending} onClick={disconnect}>Disconnect</button>
      </span>
      {answer && <span className="resource-result"><ResultLine result={answer} /></span>}
      <details className="resource-commands">
        <summary>Edit</summary>
        <MailboxForm mailbox={mailbox} />
      </details>
    </div>
  );
}

// A POST that opens the provider's sign-in in a new tab: the provider returns to PowerLoom's own page, which says to close it.
function SignInForm({ mailbox }: { mailbox: MailboxValues }) {
  return (
    <form method="post" action="/settings/mail/start" target="_blank">
      <input type="hidden" name="mailbox" value={mailbox.id} />
      <button type="submit" className="secondary small">{mailbox.isConnected ? "Sign in again" : "Sign in"}</button>
    </form>
  );
}

function MailboxStatus({ mailbox }: { mailbox: MailboxValues }) {
  if (!mailbox.isConnected) {
    return <span className="resource-target text-warn">Not connected</span>;
  }

  if (mailbox.lastError) {
    return <span className="resource-target text-warn" title={mailbox.lastError}>{mailbox.lastError}</span>;
  }

  return (
    <span className="resource-target">
      {mailbox.lastRunAt ? <>synced <TimeAgo date={mailbox.lastRunAt} /></> : "not synced yet"}
      {mailbox.parked > 0 && <span className="text-warn"> · {mailbox.parked} parked</span>}
    </span>
  );
}
