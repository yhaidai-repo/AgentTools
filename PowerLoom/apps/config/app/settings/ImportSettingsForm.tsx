"use client";

import { useActionState, type ReactNode } from "react";
import type { ImportSettings } from "@powerloom/core";
import { CronField, ResultLine, SettingsHead, KeptForm } from "@powerloom/ui";
import type { ActionResult } from "@powerloom/ui";
import type { TrustedValues } from "@/lib/mailSettings";
import { saveImportSettingsAction } from "./actions";
import { TrustedAddressesSection } from "./TrustedAddressesSection";

interface ImportSettingsFormProps {
  enabled: boolean;
  settings: ImportSettings;
  /** Each source as the import job last saw it, rendered on the server. */
  status: ReactNode;
  trusted: TrustedValues | null;
}

// Mail sync: the schedule and cap of the mail sync (connected mailboxes); PBIs linked in a mail are synced and New mail flows start.
// The whole PowerLoom's trusted addresses, whose mail it acts on, follow in the same card and save with it (user decision
// 2026-11-29).
export function ImportSettingsForm({ enabled, settings, status, trusted }: ImportSettingsFormProps) {
  const [result, action, isSaving] = useActionState<ActionResult | null, FormData>(saveImportSettingsAction, null);

  return (
    <KeptForm action={action} className="panel settings-card">
      <SettingsHead title="Mail sync" description="Reads the connected mailboxes: PBIs linked in a mail are synced, and New mail flows start." enabled={enabled} />
      <div className="settings-body">
        {status}
        <div className="field-grid">
          <CronField label="Schedule" value={settings.cron} />
          <label className="field"><span>Max mails per run</span><input name="maxItemsPerRun" type="number" min={1} defaultValue={settings.maxItemsPerRun} required /></label>
        </div>
      </div>
      <TrustedAddressesSection trusted={trusted} />
      <div className="settings-foot">
        <span className="settings-note">Results show on the Backlog under Sync and imports.</span>
        <ResultLine result={result} />
        <button type="submit" disabled={isSaving}>{isSaving ? "Saving…" : "Save"}</button>
      </div>
    </KeptForm>
  );
}
