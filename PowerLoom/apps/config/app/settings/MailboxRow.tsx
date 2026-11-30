"use client";

import { useState, useTransition } from "react";
import { ResultLine, confirmDialog } from "@powerloom/ui";
import type { ActionResult, ConfirmOptions } from "@powerloom/ui";
import { runAfterConfirm } from "@/lib/runAfterConfirm";
import { isOAuthKind } from "@/lib/mailKinds";
import type { MailboxValues } from "@/lib/mailSettings";
import { disconnectMailboxAction, sendTestMailAction, testMailboxAction } from "./mailActions";
import { MailboxForm } from "./MailboxForm";
import { MailboxStatus } from "./MailboxStatus";

// One connected mailbox of its provider's block: account and folder, how its last sync went (when, the error, the mails parked after their attempts),
// Sign in for Gmail and Microsoft 365, Test and Disconnect; the folded form below changes the rest.
export function MailboxRow({ mailbox }: { mailbox: MailboxValues }) {
  const [isPending, startTransition] = useTransition();
  const [answer, setAnswer] = useState<ActionResult | null>(null);

  const test = () => startTransition(async () => setAnswer(await testMailboxAction(mailbox.id)));
  const testMail = () => startTransition(async () => setAnswer(await sendTestMailAction(mailbox.id)));
  const disconnect = () => runAfterConfirm(confirmDialog, disconnectQuestion(mailbox.name), () => startTransition(async () => setAnswer(await disconnectMailboxAction(mailbox.id))));

  return (
    <div className="resource-row mailbox-row">
      <span className="resource-name-text">{mailbox.name}</span>
      <span className="resource-target">{mailbox.account || "not signed in"} · {mailbox.folder || "Inbox"}</span>
      <MailboxStatus mailbox={mailbox} className="resource-target" />
      <span className="resource-actions">
        {isOAuthKind(mailbox.kind) && <SignInForm mailbox={mailbox} />}
        <button type="button" className="secondary small" disabled={isPending} onClick={test}>{isPending ? "…" : "Test"}</button>
        {mailbox.canSend && <button type="button" className="secondary small" disabled={isPending} onClick={testMail}>Send test mail</button>}
        <button type="button" className="danger small" disabled={isPending} onClick={disconnect}>Disconnect</button>
      </span>
      {answer && <span className="resource-result"><ResultLine result={answer} /></span>}
      <details className="resource-commands">
        <summary>Edit</summary>
        <MailboxForm kind={mailbox.kind} mailbox={mailbox} onSaved={(message) => setAnswer({ ok: true, message })} />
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

function disconnectQuestion(name: string): ConfirmOptions {
  return { message: `Disconnect ${name}? PowerLoom forgets its sign-in and sync position; the mailbox itself is not touched. Flows whose New mail filter names it will stop matching.`, confirmLabel: "Disconnect", isDanger: true };
}
