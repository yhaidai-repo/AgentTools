"use client";

import { SettingsHead } from "@powerloom/ui";
import type { LinkJobValues, MailboxValues } from "@/lib/mailSettings";

interface LinkJobProps {
  linkJob: LinkJobValues;
  mailboxes: MailboxValues[];
}

// The PBIs part of the Mail sync card, shown only with Azure DevOps: the one mailbox of the vault whose mails' PBI links sync,
// and the subjects it looks for. It saves with the card. Either value is null while PowerLoom isn't reachable: then no field,
// so an empty form can't overwrite the saved job.
export function LinkJobSection({ linkJob, mailboxes }: { linkJob: LinkJobValues | null; mailboxes: MailboxValues[] | null }) {
  const isReadable = linkJob !== null && mailboxes !== null;

  return (
    <div className="card-section">
      <SettingsHead title="PBIs linked in mails" description="Mails from the chosen mailbox whose subject contains one of these: their Azure DevOps work item links sync those PBIs and start New PBI flows." />
      <div className="settings-body">
        {isReadable ? <LinkJobFields linkJob={linkJob} mailboxes={mailboxes} /> : <p className="text-warn">PBIs linked in mails: unknown, PowerLoom isn&apos;t reachable.</p>}
      </div>
    </div>
  );
}

// Why the saved choice reads no mail, if it does; the sync skips a mailbox that is turned off or not connected.
function ChosenMailboxWarning({ chosenId, chosen }: { chosenId: string | null; chosen?: MailboxValues }) {
  if (chosenId === null) {
    return null;
  }

  if (!chosen) {
    return <p className="text-warn">The chosen mailbox was removed: PBI linking is off until you choose one.</p>;
  }

  if (!chosen.enabled || !chosen.isConnected) {
    return <p className="text-warn">PBI linking does nothing until the chosen mailbox is enabled and connected.</p>;
  }

  return null;
}

function LinkJobFields({ linkJob, mailboxes }: LinkJobProps) {
  const chosen = mailboxes.find((mailbox) => mailbox.id === linkJob.mailboxId);

  return (
    <>
      <ChosenMailboxWarning chosenId={linkJob.mailboxId} chosen={chosen} />
      <div className="field-grid">
        <label className="field">
          <span>Mailbox</span>
          <select key={chosen?.id ?? ""} name="mailboxId" defaultValue={chosen?.id ?? ""}>
            <option value="">Off</option>
            {mailboxes.map((mailbox) => <option key={mailbox.id} value={mailbox.id}>{mailbox.name}</option>)}
          </select>
        </label>
        <label className="field"><span>Subjects<small>one per line</small></span><textarea name="subjects" rows={3} defaultValue={linkJob.subjects.join("\n")} /></label>
      </div>
    </>
  );
}
