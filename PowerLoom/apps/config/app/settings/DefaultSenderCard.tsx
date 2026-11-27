"use client";

import { useActionState } from "react";
import { KeptForm, ResultLine, SettingsHead } from "@powerloom/ui";
import type { ActionResult } from "@powerloom/ui";
import { senderValue } from "@/lib/mailSender";
import type { SendersValues } from "@/lib/mailSettings";
import { saveDefaultSenderAction } from "./mailActions";

type Sender = SendersValues["senders"][number];

// The mailbox PowerLoom sends its own mail from (problem reports), for the whole PowerLoom. Only a mailbox that can send is listed; a single one is the
// default on its own. `senders` is null while PowerLoom isn't reachable.
export function DefaultSenderCard({ senders }: { senders: SendersValues | null }) {
  return (
    <section className="panel settings-card">
      <SettingsHead title="Default send mailbox" description="For the whole PowerLoom, not only this vault. PowerLoom sends its own mail from this mailbox." />
      <div className="settings-body">
        <SendersBody senders={senders} />
      </div>
    </section>
  );
}

function SendersBody({ senders }: { senders: SendersValues | null }) {
  if (!senders) {
    return <p className="text-warn">Default send mailbox: unknown, PowerLoom isn&apos;t reachable.</p>;
  }

  if (senders.senders.length === 0) {
    return <p className="hint">Add SMTP settings to an IMAP mailbox to send mail.</p>;
  }

  if (senders.senders.length === 1) {
    return <p className="hint">{describe(senders.senders[0])} is the default: it is the only mailbox that can send.</p>;
  }

  return <SenderPicker senders={senders} />;
}

function SenderPicker({ senders }: { senders: SendersValues }) {
  const [result, action, isSaving] = useActionState<ActionResult | null, FormData>(saveDefaultSenderAction, null);
  const current = senders.default ? senderValue(senders.default) : "";

  return (
    <KeptForm action={action}>
      {senders.needsChoice && <p className="text-warn">Several mailboxes can send and none is the default: choose one, or PowerLoom can&apos;t send mail.</p>}
      <label className="field">
        <span>Send from</span>
        <select key={current} name="sender" defaultValue={current} required>
          {!senders.default && <option value="" disabled>Choose a mailbox</option>}
          {senders.senders.map((sender) => <option key={senderValue(sender)} value={senderValue(sender)}>{describe(sender)}</option>)}
        </select>
      </label>
      <div className="actions">
        <button type="submit" disabled={isSaving}>{isSaving ? "Saving…" : "Save"}</button>
        <ResultLine result={result} />
      </div>
    </KeptForm>
  );
}

function describe(sender: Sender): string {
  return `${sender.name} (${sender.account || sender.kind}, vault ${sender.vault})`;
}
