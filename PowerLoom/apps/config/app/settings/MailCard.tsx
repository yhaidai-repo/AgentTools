import { SettingsHead } from "@powerloom/ui";
import { MAIL_BLOCKS, canAddMailbox, type MailKind } from "@/lib/mailKinds";
import type { MailValues } from "@/lib/mailSettings";
import { GmailClientNote } from "./GmailClientNote";
import { MailOAuthForm } from "./MailOAuthForm";
import { MailboxForm } from "./MailboxForm";
import { MailboxRow } from "./MailboxRow";

// Mail (plan AD): the vault's read-only mailboxes, one block per kind: Google (Gmail), Microsoft (Outlook / 365) and IMAP. The Microsoft block
// holds the Entra app; Gmail has none (it signs in with the Google account's client, user decision 2026-11-29: until that is set up, no Gmail
// mailbox can be added) and IMAP has none. Each block holds its own mailboxes. A mail whose subject names ADO work items syncs those PBIs, and a New mail
// flow (its filter is on the flow's trigger in Flow) starts on a mail that matches it. The schedule is Sync → Mail sync. `values` is null
// while PowerLoom isn't reachable.
export function MailCard({ values }: { values: MailValues | null }) {
  if (!values) {
    return (
      <section className="panel settings-card">
        <SettingsHead title="Mail" />
        <div className="settings-body"><p className="text-warn">PowerLoom isn&apos;t reachable: the mailboxes can&apos;t be read.</p></div>
      </section>
    );
  }

  return <>{MAIL_BLOCKS.map((block) => <MailBlock key={block.kind} kind={block.kind} title={block.title} values={values} />)}</>;
}

function MailBlock({ kind, title, values }: { kind: MailKind; title: string; values: MailValues }) {
  const mailboxes = values.mailboxes.filter((mailbox) => mailbox.kind === kind);

  return (
    <section className="panel settings-card">
      <SettingsHead title={title} />
      {kind === "gmail" && <GmailClientNote hasGoogleClient={values.hasGoogleClient} />}
      {kind === "microsoft365" && <MailOAuthForm values={values} />}
      <div className="settings-body">
        {mailboxes.map((mailbox) => <MailboxRow key={mailbox.id} mailbox={mailbox} />)}
        <div className="mailbox-start">
          {mailboxes.length === 0 && <p className="hint">No mailboxes yet.</p>}
          {canAddMailbox(kind, values.hasGoogleClient) ? (
            <details className="add-form">
              <summary>+ Add mailbox</summary>
              <MailboxForm kind={kind} />
            </details>
          ) : (
            <button type="button" className="secondary small" disabled>+ Add mailbox</button>
          )}
        </div>
      </div>
    </section>
  );
}
