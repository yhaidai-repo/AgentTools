import { SettingsHead } from "@powerloom/ui";
import type { MailValues } from "@/lib/mailSettings";
import { MailOAuthForm } from "./MailOAuthForm";
import { MailboxForm } from "./MailboxForm";
import { MailboxRow } from "./MailboxRow";

// Mail (plan AD): the vault's mailboxes (Gmail, Microsoft 365, any IMAP server), read only. A mail whose subject names ADO work items
// syncs those PBIs, and a New mail flow (its filter is on the flow's trigger in Flow) starts on a mail that matches it. The schedule
// is Sync → Mail import. `values` is null while PowerLoom isn't reachable.
export function MailCard({ values }: { values: MailValues | null }) {
  return (
    <section className="panel settings-card">
      <SettingsHead title="Mail" description="Read-only mailboxes: mails with ADO work item links sync those PBIs, and New mail flows start on the mails their filter matches. The schedule is on the Sync page." />
      {values ? <MailBody values={values} /> : <div className="settings-body"><p className="text-warn">PowerLoom isn&apos;t reachable: the mailboxes can&apos;t be read.</p></div>}
    </section>
  );
}

function MailBody({ values }: { values: MailValues }) {
  return (
    <>
      <MailOAuthForm values={values} />
      <div className="settings-body">
        {values.mailboxes.length === 0 ? <p className="hint">No mailboxes yet.</p> : values.mailboxes.map((mailbox) => <MailboxRow key={mailbox.id} mailbox={mailbox} />)}
        <details className="add-form">
          <summary>+ Add a mailbox</summary>
          <MailboxForm />
        </details>
      </div>
    </>
  );
}
