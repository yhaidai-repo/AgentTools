"use client";

import { useActionState, type ReactNode } from "react";
import type { ImportSettings } from "@powerloom/core";
import { CronField, ResultLine, SettingsHead, KeptForm } from "@powerloom/ui";
import type { ActionResult } from "@powerloom/ui";
import { saveImportSettingsAction } from "./actions";

interface ImportSettingsFormProps {
  enabled: boolean;
  importFolder: string | null;
  inboxPath: string;
  settings: ImportSettings;
  /** Each source as the import job last saw it, rendered on the server. */
  status: ReactNode;
}

// Mail import: the schedule and cap of the mail sync (connected mailboxes) and the meetings import; PBIs linked in a mail are synced and New mail flows start.
export function ImportSettingsForm({ enabled, importFolder, inboxPath, settings, status }: ImportSettingsFormProps) {
  const [result, action, isSaving] = useActionState<ActionResult | null, FormData>(saveImportSettingsAction, null);

  return (
    <KeptForm action={action} className="panel settings-card">
      <SettingsHead title="Mail import" description="Reads the connected mailboxes: PBIs linked in a mail are synced, and New mail flows start. Also reads the meetings inbox." enabled={enabled} />
      <div className="settings-body">
        {status}
        <div className="field-grid">
          <label className="field"><span>Import folder<small>inside {inboxPath}; empty = its root</small></span><input name="importFolder" defaultValue={importFolder ?? ""} /></label>
          <CronField label="Schedule" value={settings.cron} />
          <label className="field"><span>Max mails per run</span><input name="maxItemsPerRun" type="number" min={1} defaultValue={settings.maxItemsPerRun} required /></label>
        </div>
      </div>
      <div className="settings-foot">
        <span className="settings-note">Results show on the Backlog under Sync and imports.</span>
        <ResultLine result={result} />
        <button type="submit" disabled={isSaving}>{isSaving ? "Saving…" : "Save"}</button>
      </div>
    </KeptForm>
  );
}
