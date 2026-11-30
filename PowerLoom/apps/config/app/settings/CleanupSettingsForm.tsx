"use client";

import { useActionState, useState } from "react";
import type { CleanupSettings } from "@powerloom/core";
import { ResultLine, SettingsHead, KeptForm, presetOf, withPeriod } from "@powerloom/ui";
import type { ActionResult, CleanupPeriodField, CleanupPeriods, LogRetentionDays, LogRetentionField } from "@powerloom/ui";
import type { CleanupReport } from "@/lib/cleanupLastRun";
import type { StorageUsage } from "@/lib/cleanupUsage";
import type { CleanupPreviewState } from "@/models/CleanupPreviewState";
import { previewCleanupAction, runCleanupServerAction, saveCleanupSettingsAction } from "./actions";
import { CleanupAreaRows } from "./CleanupAreaRows";
import { CleanupLastRun } from "./CleanupLastRun";
import { CleanupModeField } from "./CleanupModeField";
import { CleanupPresetField } from "./CleanupPresetField";
import { CleanupPreview } from "./CleanupPreview";
import { StorageLimitField } from "./StorageLimitField";

interface CleanupSettingsFormProps {
  settings: CleanupSettings;
  usage: Promise<StorageUsage | null>;
  /** The agents' log keep periods that apply now, for the whole PowerLoom. */
  logDays: LogRetentionDays;
  /** The vault's last cleanup report, shown under the card; null before the first run. */
  lastRun: CleanupReport | null;
}

// Artefact cleanup, daily at 21:00 in the vault's Work hours time zone and when storage passes the limit: each store's items past their keep period go;
// in Report only the job only reports (Status page) what would go. A store set to Never delete is switched off. Preview
// lists what a cleanup would take now, whatever the mode says. Containers and volumes of local SQL servers are never
// removed. The agents' logs are kept as long as the rows' "all vaults" periods say (user decision 2026-11-28: log
// retention lives in this card); Save stores them for the whole PowerLoom.
export function CleanupSettingsForm({ settings, usage, logDays: savedLogDays, lastRun }: CleanupSettingsFormProps) {
  const [result, action, isSaving] = useActionState<ActionResult | null, FormData>(saveCleanupSettingsAction, null);
  const [runResult, run, isRunning] = useActionState<ActionResult | null, FormData>(runCleanupServerAction, null);
  const [preview, previewRun, isPreviewing] = useActionState<CleanupPreviewState | null, FormData>(previewCleanupAction, null);
  const [periods, setPeriods] = useState<CleanupPeriods>(settings);
  const [logDays, setLogDays] = useState<LogRetentionDays>(savedLogDays);

  function changePeriod(field: CleanupPeriodField, days: number) {
    setPeriods((current) => withPeriod(current, field, days));
  }

  function changeLogPeriod(field: LogRetentionField, days: number) {
    setLogDays((current) => ({ ...current, [field]: days }));
  }

  return (
    <KeptForm action={action} actions={{ run, preview: previewRun }} className="panel settings-card">
      <SettingsHead title="Artefact cleanup" description={<>Daily at 21:00 your time (the Work hours zone, or this PC&apos;s when none is saved), and when storage passes the limit. Statistics (runs, tokens, cost, reports) stay in the database.</>} />
      <div className="settings-body">
        <CleanupPresetField active={presetOf(periods)} onPick={setPeriods} />
        <CleanupAreaRows usage={usage} periods={periods} savedPeriods={settings} onChange={changePeriod} logDays={logDays} savedLogDays={savedLogDays} onLogChange={changeLogPeriod} />
        <div className="cleanup-options">
          <CleanupModeField dryRun={settings.dryRun} />
          <StorageLimitField usage={usage} savedMb={settings.storageLimitMb} />
        </div>
      </div>
      <div className="settings-foot">
        <CleanupLastRun report={lastRun} />
        <ResultLine result={runResult ?? result} />
        <button type="submit" data-action="preview" disabled={isPreviewing} className="secondary">{isPreviewing ? "Listing…" : "Preview"}</button>
        <button type="submit" data-action="run" disabled={isRunning} className="secondary">{isRunning ? "Starting…" : "Run now"}</button>
        <button type="submit" disabled={isSaving}>{isSaving ? "Saving…" : "Save"}</button>
      </div>
      <CleanupPreview preview={preview} />
    </KeptForm>
  );
}
