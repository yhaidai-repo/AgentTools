"use client";

import { useActionState, useState } from "react";
import { KeptForm, ResultLine } from "@powerloom/ui";
import type { ActionResult } from "@powerloom/ui";
import { MAIL_KINDS } from "@/lib/mailKinds";
import type { MailboxValues } from "@/lib/mailSettings";
import { saveMailboxAction } from "./mailActions";

const NEW_MAILBOX_KIND = MAIL_KINDS[0].value;
const DEFAULT_LINK_JOB_SUBJECTS = ["Backlog Refinement", "Sprint Planning"];

// A mailbox to connect (no `mailbox`) or to change (plan AD): its name, the one folder or label to read (empty = the Inbox), the subjects
// the link job follows, and for IMAP the server. The app password is written, never shown again; an empty field keeps the saved one,
// and PowerLoom asks for it again when the host, port or user changed. Gmail and Microsoft 365 sign in afterwards, from the row.
export function MailboxForm({ mailbox }: { mailbox?: MailboxValues }) {
  const [result, action, isSaving] = useActionState<ActionResult | null, FormData>(saveMailboxAction, null);
  const [kind, setKind] = useState<string>(mailbox?.kind ?? NEW_MAILBOX_KIND);
  const subjects = mailbox?.linkJobSubjects ?? DEFAULT_LINK_JOB_SUBJECTS;

  return (
    <KeptForm action={action} clearOn={mailbox ? null : result}>
      {mailbox && <input type="hidden" name="id" value={mailbox.id} />}
      {mailbox && <input type="hidden" name="kind" value={mailbox.kind} />}
      <input type="hidden" name="enabled" value={String(mailbox?.enabled ?? true)} />
      <div className="field-grid">
        <label className="field"><span>Name<small>shown here and in the New mail filter</small></span><input name="name" defaultValue={mailbox?.name} maxLength={60} required /></label>
        <label className="field"><span>Kind</span>
          <select name={mailbox ? undefined : "kind"} value={kind} disabled={mailbox !== undefined} onChange={(event) => setKind(event.target.value)}>
            {MAIL_KINDS.map((entry) => <option key={entry.value} value={entry.value}>{entry.label}</option>)}
          </select>
        </label>
        <label className="field"><span>{kind === "gmail" ? "Label" : "Folder"}<small>one only; empty = the Inbox</small></span><input name="folder" defaultValue={mailbox?.folder} autoComplete="off" /></label>
        <label className="field"><span>Link job subjects<small>one per line; ADO work item links in mails with one of these in the subject sync those PBIs; none = off</small></span><textarea name="linkJobSubjects" rows={2} defaultValue={subjects.join("\n")} /></label>
        {kind === "imap" && <ImapFields mailbox={mailbox} />}
      </div>
      <div className="actions">
        <button type="submit" disabled={isSaving}>{isSaving ? "Saving…" : mailbox ? "Save mailbox" : "Add mailbox"}</button>
        <ResultLine result={result} />
      </div>
    </KeptForm>
  );
}

function ImapFields({ mailbox }: { mailbox?: MailboxValues }) {
  return (
    <>
      <label className="field"><span>IMAP host</span><input name="imapHost" defaultValue={mailbox?.imapHost} placeholder="imap.example.com" autoComplete="off" required /></label>
      <label className="field"><span>Port</span><input name="imapPort" type="number" min={1} max={65535} defaultValue={mailbox?.imapPort ?? 993} required /></label>
      <label className="field"><span>User</span><input name="imapUser" defaultValue={mailbox?.imapUser} autoComplete="off" required /></label>
      <label className="field"><span>App password<small>{mailbox?.hasImapPassword ? "set; needed again if the host, port or user changes" : "an app password, not the account's own"}</small></span><input name="imapPassword" type="password" autoComplete="new-password" placeholder={mailbox?.hasImapPassword ? "•••••••• unchanged" : ""} required={!mailbox?.hasImapPassword} /></label>
      <label className="field"><span>Server name in Authentication-Results<small>only for &quot;require DMARC pass&quot;; empty = no verdict</small></span><input name="dmarcAuthservId" defaultValue={mailbox?.dmarcAuthservId} autoComplete="off" /></label>
      <label className="inline mail-tls"><input type="checkbox" name="imapSsl" defaultChecked={mailbox?.imapSsl ?? true} />TLS from the first byte (port 993); unticked = STARTTLS, which must succeed</label>
    </>
  );
}
