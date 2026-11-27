"use client";

import { useActionState } from "react";
import type { CleanupSettings } from "@powerloom/core";
import { ResultLine, SettingsHead, SwitchField, KeptForm } from "@powerloom/ui";
import type { ActionResult } from "@powerloom/ui";
import type { CleanupPreviewState } from "@/models/CleanupPreviewState";
import { previewCleanupAction, runCleanupServerAction, saveCleanupSettingsAction } from "./actions";
import { CleanupPreview } from "./CleanupPreview";

interface CleanupSettingsFormProps {
  settings: CleanupSettings;
}

// In pairs, a row each: closed PBI folders then their trash, failed imports and run events, the two browser
// recording buffers, then the SQL snapshot exports and the automatic local SQL backups.
const DAY_FIELDS: { name: keyof CleanupSettings; label: string; hint: string }[] = [
  { name: "closedPbiDays", label: "Closed PBI folders", hint: "backlog notes to the trash after closed/done" },
  { name: "trashDays", label: "Trash", hint: "vault and backlog .trash/" },
  { name: "failedImportDays", label: "Failed imports", hint: "import inbox failed/ files" },
  { name: "runEventDays", label: "Run events", hint: "per-tool trace of successful runs" },
  { name: "failedRunEventDays", label: "Events of failed runs", hint: "failed, blocked or unfinished runs; at least the days above, 0 keeps them" },
  { name: "browserArtefactDays", label: "Browser recordings", hint: "a run's video and trace (DevHub)" },
  { name: "failedRunBrowserArtefactDays", label: "Recordings of failed runs", hint: "a failed case or a reported bug" },
  { name: "sqlSnapshotDays", label: "SQL snapshot exports", hint: ".sql-snapshots/ folders; the newest of each name stays" },
  { name: "sqlAutoBackupDays", label: "Local SQL auto backups", hint: "taken before a restore; the newest of each database stays" },
];

// Artefact cleanup, daily at 03:00 UTC: each store's items past their buffer go; while Dry run is on the job only
// reports (Status page) what would go. 0 days switches a store off. Preview lists what a cleanup would take now,
// whatever Dry run says. Containers and volumes of local SQL servers are never removed.
export function CleanupSettingsForm({ settings }: CleanupSettingsFormProps) {
  const [result, action, isSaving] = useActionState<ActionResult | null, FormData>(saveCleanupSettingsAction, null);
  const [runResult, run, isRunning] = useActionState<ActionResult | null, FormData>(runCleanupServerAction, null);
  const [preview, previewRun, isPreviewing] = useActionState<CleanupPreviewState | null, FormData>(previewCleanupAction, null);

  return (
    <KeptForm action={action} actions={{ run, preview: previewRun }} className="panel settings-card">
      <SettingsHead title="Artefact cleanup" description="Daily at 03:00 UTC: closed PBI folders, trash, failed imports, run events, the tool call and outside reads logs and failure reports (their days are the Log retention below), browser recordings, SQL snapshot exports and automatic local SQL backups past their buffer. Statistics (runs, tokens, cost, reports) stay in the database." />
      <div className="settings-body">
        <SwitchField name="dryRun" label="Dry run" hint="only report what would go" defaultChecked={settings.dryRun} />
        <div className="field-grid">
          {DAY_FIELDS.map((field) => (
            <label key={field.name} className="field"><span>{field.label}<small>{field.hint}; days, 0 = off</small></span><input name={field.name} type="number" min={0} defaultValue={settings[field.name] as number} required /></label>
          ))}
        </div>
      </div>
      <div className="settings-foot">
        <span className="settings-note">The last report is on the dashboard&apos;s Application tab.</span>
        <ResultLine result={runResult ?? result} />
        <button type="submit" data-action="preview" disabled={isPreviewing} className="secondary">{isPreviewing ? "Listing…" : "Preview"}</button>
        <button type="submit" data-action="run" disabled={isRunning} className="secondary">{isRunning ? "Starting…" : "Run now"}</button>
        <button type="submit" disabled={isSaving}>{isSaving ? "Saving…" : "Save"}</button>
      </div>
      <CleanupPreview preview={preview} />
    </KeptForm>
  );
}
