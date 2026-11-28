"use client";

import { useActionState } from "react";
import { KeptForm, ResultLine, SettingsHead } from "@powerloom/ui";
import type { ActionResult } from "@powerloom/ui";
import type { LinkJobValues, MailboxValues } from "@/lib/mailSettings";
import { saveLinkJobAction } from "./mailActions";

interface LinkJobProps {
  linkJob: LinkJobValues;
  mailboxes: MailboxValues[];
}

// Configuration → Sync → PBIs from meeting mails: the one mailbox of the vault the link job reads, and the subjects it looks for.
// Either value is null while PowerLoom isn't reachable.
export function LinkJobForm({ linkJob, mailboxes }: { linkJob: LinkJobValues | null; mailboxes: MailboxValues[] | null }) {
  const [result, action, isSaving] = useActionState<ActionResult | null, FormData>(saveLinkJobAction, null);
  const isReadable = linkJob !== null && mailboxes !== null;

  return (
    <KeptForm action={action} className="panel settings-card">
      <SettingsHead title="PBIs from meeting mails" description="Mails whose subject contains one of these: their Azure DevOps work item links sync those PBIs and start New PBI flows." />
      <div className="settings-body">
        {isReadable ? <LinkJobFields linkJob={linkJob} mailboxes={mailboxes} /> : <p className="hint">PowerLoom isn&apos;t reachable: this setting can&apos;t be read.</p>}
      </div>
      <div className="settings-foot">
        <ResultLine result={result} />
        <button type="submit" disabled={isSaving || !isReadable}>{isSaving ? "Saving…" : "Save"}</button>
      </div>
    </KeptForm>
  );
}

// Why the saved choice reads no mail, if it does; the sync skips a mailbox that is turned off or not connected.
function ChosenMailboxWarning({ chosenId, chosen }: { chosenId: string | null; chosen?: MailboxValues }) {
  if (chosenId === null) {
    return null;
  }

  if (!chosen) {
    return <p className="text-warn">The chosen mailbox was removed: the job is off until you choose one.</p>;
  }

  if (!chosen.enabled || !chosen.isConnected) {
    return <p className="text-warn">The job does nothing until the chosen mailbox is enabled and connected.</p>;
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
