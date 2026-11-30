"use client";

import { useActionState, type ReactNode } from "react";
import type { ImportSettings } from "@powerloom/core";
import { CronField, ResultLine, SettingsHead, KeptForm } from "@powerloom/ui";
import type { ActionResult } from "@powerloom/ui";
import type { LinkJobValues, MailboxValues, TrustedValues } from "@/lib/mailSettings";
import { saveImportSettingsAction } from "./actions";
import { LinkJobSection } from "./LinkJobSection";
import { TrustedAddressesSection } from "./TrustedAddressesSection";

interface ImportSettingsFormProps {
  enabled: boolean;
  settings: ImportSettings;
  /** Each source as the import job last saw it, rendered on the server. */
  status: ReactNode;
  trusted: TrustedValues | null;
  /** Whether the vault has Azure DevOps: only then do linked PBIs sync, the PBIs part shows and the Backlog shows the imports. */
  hasAdo: boolean;
  /** The PBI link job and the vault's mailboxes, read only with Azure DevOps; null while PowerLoom isn't reachable. */
  linkJob: LinkJobValues | null;
  mailboxes: MailboxValues[] | null;
}

// Mail sync: the schedule and cap of the mail sync (connected mailboxes); New mail flows start, and with Azure DevOps the PBIs linked
// in the chosen mailbox's matching mails are synced: that PBIs part sits in the same card and saves with it (user decision 2026-12-01).
// The whole PowerLoom's trusted addresses, whose mail it acts on, follow in the same card and save with it (user decision
// 2026-11-29).
export function ImportSettingsForm({ enabled, settings, status, trusted, hasAdo, linkJob, mailboxes }: ImportSettingsFormProps) {
  const [result, action, isSaving] = useActionState<ActionResult | null, FormData>(saveImportSettingsAction, null);

  return (
    <KeptForm action={action} className="panel settings-card">
      <SettingsHead title="Mail sync" description={hasAdo ? "Reads the connected mailboxes: New mail flows start, and PBIs linked in mails from the chosen mailbox whose subject matches are synced." : "Reads the connected mailboxes: New mail flows start."} enabled={enabled} />
      <div className="settings-body">
        {status}
        <div className="field-grid">
          <CronField label="Schedule" value={settings.cron} />
          <label className="field"><span>Max mails per run</span><input name="maxItemsPerRun" type="number" min={1} defaultValue={settings.maxItemsPerRun} required /></label>
        </div>
      </div>
      {hasAdo && <LinkJobSection linkJob={linkJob} mailboxes={mailboxes} />}
      <TrustedAddressesSection trusted={trusted} />
      <div className="settings-foot">
        <span className="settings-note">{hasAdo ? "Results show in Flow (New mail executions), on Tasks, and for linked PBIs on the Backlog." : "Results show in Flow (New mail executions) and on Tasks."}</span>
        <ResultLine result={result} />
        <button type="submit" disabled={isSaving}>{isSaving ? "Saving…" : "Save"}</button>
      </div>
    </KeptForm>
  );
}
