import Link from "next/link";
import { mailboxHasProblem } from "@/lib/mailboxStatus";
import type { MailboxValues } from "@/lib/mailSettings";
import { MailboxStatus } from "./MailboxStatus";

// The sources of the mail sync as they are now: each connected mailbox, with how its last sync went (the same line as on its row in
// Integrations). An amber dot for a mailbox that can't be read or gave up on mails, never red text (user decision 2026-10-18).
// `mailboxes` is null while PowerLoom isn't reachable.
export function ImportStatus({ mailboxes }: { mailboxes: MailboxValues[] | null }) {
  if (mailboxes === null) {
    return <p className="hint">PowerLoom isn&apos;t reachable: the mailboxes can&apos;t be read.</p>;
  }

  if (mailboxes.length === 0) {
    return <p className="text-warn">No mailbox connected: add one in <Link href="/integrations">Integrations</Link> (IMAP, Microsoft or Google).</p>;
  }

  return (
    <div className="source-rows">
      {mailboxes.map((mailbox) => (
        <div key={mailbox.id} className="source-row">
          <span className={mailboxHasProblem(mailbox) ? "dot warn" : "dot ok"} />
          <span>{mailbox.name}</span>
          <MailboxStatus mailbox={mailbox} className="hint" />
        </div>
      ))}
    </div>
  );
}
