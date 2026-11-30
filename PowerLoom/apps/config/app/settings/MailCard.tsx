import { SettingsHead } from "@powerloom/ui";
import { MAIL_BLOCKS, mailboxesOfKind, type MailKind } from "@/lib/mailKinds";
import type { MailValues } from "@/lib/mailSettings";
import { MailOAuthForm } from "./MailOAuthForm";
import { MailboxList } from "./MailboxList";

// Mail (plan AD): the vault's read-only mailboxes, one block per kind: Microsoft (Outlook / 365) and IMAP. Gmail mailboxes are managed only in the Google block. The Microsoft block holds the Entra app; IMAP has none. A mail whose subject
// names ADO work items syncs those PBIs, and a New mail flow (its filter is on the flow's trigger in Flow) starts on a mail that matches it. The schedule is
// Sync → Mail sync. `values` is null while PowerLoom isn't reachable.
export function MailCard({ values }: { values: MailValues | null }) {
  if (!values) {
    return (
      <section className="panel settings-card">
        <SettingsHead title="Mail" />
        <div className="settings-body"><p className="text-warn">PowerLoom isn&apos;t reachable: the mailboxes can&apos;t be read.</p></div>
      </section>
    );
  }

  return (
    <>
      {MAIL_BLOCKS.map((block) => <MailBlock key={block.kind} kind={block.kind} title={block.title} values={values} />)}
    </>
  );
}

function MailBlock({ kind, title, values }: { kind: MailKind; title: string; values: MailValues }) {
  return (
    <section className="panel settings-card">
      <SettingsHead title={title} />
      {kind === "microsoft365" && <MailOAuthForm values={values} />}
      <MailboxList kind={kind} mailboxes={mailboxesOfKind(values.mailboxes, kind)} hasGoogleClient={values.hasGoogleClient} />
    </section>
  );
}
