import { canAddMailbox, type MailKind } from "@/lib/mailKinds";
import type { MailboxValues } from "@/lib/mailSettings";
import { MailboxForm } from "./MailboxForm";
import { MailboxRow } from "./MailboxRow";

const NO_MAILBOXES: Record<MailKind, string> = {
  microsoft365: "No Microsoft mailboxes.",
  imap: "No IMAP mailboxes.",
  gmail: "No Gmail mailboxes.",
};

// The connected mailboxes of one kind with "+ Add mailbox"; a Gmail mailbox can be added only once the vault's Google client is set up.
export function MailboxList({ kind, mailboxes, hasGoogleClient }: { kind: MailKind; mailboxes: MailboxValues[]; hasGoogleClient: boolean }) {
  return (
    <div className="settings-body">
      {mailboxes.map((mailbox) => <MailboxRow key={mailbox.id} mailbox={mailbox} />)}
      <div className="mailbox-start">
        {mailboxes.length === 0 && <p className="hint">{NO_MAILBOXES[kind]}</p>}
        {canAddMailbox(kind, hasGoogleClient) ? (
          <details className="add-form">
            <summary>+ Add mailbox</summary>
            <MailboxForm kind={kind} />
          </details>
        ) : (
          <button type="button" className="secondary small" disabled>+ Add mailbox</button>
        )}
      </div>
    </div>
  );
}
