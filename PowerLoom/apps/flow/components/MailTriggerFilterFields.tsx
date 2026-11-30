"use client";

import type { MailTriggerFilter } from "@powerloom/db/src/models/FlowTrigger";
import { filterHint, mailboxOptions } from "@/lib/mailFilter";
import { useMailboxes } from "./PipelineContext";

interface MailTriggerFilterFieldsProps {
  filter: MailTriggerFilter | null;
  disabled: boolean;
  onChange(filter: MailTriggerFilter): void;
}

// The small filter of a New mail trigger (plan AD, user decision 2026-11-11), inline in the trigger's menu: which mailbox, whose mail
// (an address or a domain) and what the subject contains. A flow needs the sender or the subject: the hint says so before the save.
export function MailTriggerFilterFields({ filter, disabled, onChange }: MailTriggerFilterFieldsProps) {
  const mailboxes = useMailboxes() ?? [];
  const current = filter ?? {};
  const hint = filterHint(filter);
  const change = (changes: Partial<MailTriggerFilter>) => onChange({ ...current, ...changes });

  return (
    <div className="mail-filter" role="group" aria-label="New mail filter">
      <label>
        <span>Mailbox</span>
        <select aria-label="Mailbox" value={current.mailbox ?? ""} disabled={disabled} onChange={(event) => change({ mailbox: event.target.value || null })}>
          <option value="">Any mailbox</option>
          {mailboxOptions(mailboxes, current.mailbox ?? "").map((mailbox) => <option key={mailbox.id} value={mailbox.id}>{mailbox.name}</option>)}
        </select>
      </label>
      <label>
        <span>Sender</span>
        <input aria-label="Sender" value={current.sender ?? ""} disabled={disabled} placeholder="name@example.com or example.com" onChange={(event) => change({ sender: event.target.value })} />
      </label>
      <label>
        <span>Subject contains</span>
        <input aria-label="Subject contains" value={current.subject ?? ""} disabled={disabled} onChange={(event) => change({ subject: event.target.value })} />
      </label>
      <label className="check">
        <input type="checkbox" checked={current.requireDmarcPass === true} disabled={disabled} onChange={(event) => change({ requireDmarcPass: event.target.checked })} />
        <span>Require DMARC pass</span>
      </label>
      {hint && <p className="mail-filter-hint">{hint}</p>}
    </div>
  );
}
