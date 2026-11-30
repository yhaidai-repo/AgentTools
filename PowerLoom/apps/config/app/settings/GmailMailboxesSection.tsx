import { SettingsHead } from "@powerloom/ui";
import { mailboxesOfKind } from "@/lib/mailKinds";
import type { MailValues } from "@/lib/mailSettings";
import { GmailClientNote } from "./GmailClientNote";
import { MailboxList } from "./MailboxList";

// The third part of the Google block (user decision 2026-11-30): the Gmail mailboxes, signed in with the block's client. `mail` is null while PowerLoom isn't reachable.
export function GmailMailboxesSection({ mail }: { mail: MailValues | null }) {
  return (
    <div className="card-section">
      <SettingsHead title="Gmail mailboxes" description="Read-only. Sign-in asks only for the Gmail permission, and a mailbox can be a different Google account than the one above." />
      {mail ? <GmailMailboxes mail={mail} /> : <div className="settings-body"><p className="text-warn">PowerLoom isn&apos;t reachable: the mailboxes can&apos;t be read.</p></div>}
    </div>
  );
}

function GmailMailboxes({ mail }: { mail: MailValues }) {
  return (
    <>
      <GmailClientNote hasGoogleClient={mail.hasGoogleClient} />
      <MailboxList kind="gmail" mailboxes={mailboxesOfKind(mail.mailboxes, "gmail")} hasGoogleClient={mail.hasGoogleClient} />
    </>
  );
}
