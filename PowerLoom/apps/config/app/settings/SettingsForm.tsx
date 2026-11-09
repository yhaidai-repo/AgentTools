"use client";

import { useActionState } from "react";
import type { SyncSettings } from "@powerloom/core";
import type { SyncHandler } from "@powerloom/core/src/models/SyncHandlers";
import { CronField, ResultLine, SettingsHead, SprintField, KeptForm } from "@powerloom/ui";
import type { ActionResult, SprintOption } from "@powerloom/ui";
import { saveSettings } from "./actions";
import { HandledByField } from "./HandledByField";

interface SettingsFormProps {
  enabled: boolean;
  sync: SyncSettings;
  sprintOptions: SprintOption[] | null;
  currentSprint: string | null;
  handler: SyncHandler;
  flowInstalled: boolean;
}

// PBI sync: which sprint the vault pulls, how often (its ADO integration says from where).
export function SettingsForm({ enabled, sync, sprintOptions, currentSprint, handler, flowInstalled }: SettingsFormProps) {
  const [result, action, isSaving] = useActionState<ActionResult | null, FormData>(saveSettings, null);

  return (
    <KeptForm action={action} className="panel settings-card">
      <SettingsHead title="PBI sync" description="Pulls the sprint's PBIs on the schedule." enabled={enabled} />
      <div className="settings-body field-grid">
        <div className="field"><span>Sprint</span><SprintField value={sync.sprint} options={sprintOptions} current={currentSprint} /></div>
        <CronField label="Schedule" value={sync.cron} />
        <label className="field"><span>Max PBIs per sync</span><input name="maxItemsPerRun" type="number" min={1} defaultValue={sync.maxItemsPerRun} required /></label>
        <HandledByField handler={handler} flowInstalled={flowInstalled} />
      </div>
      <div className="settings-foot">
        <ResultLine result={result} />
        <button type="submit" disabled={isSaving}>{isSaving ? "Saving…" : "Save"}</button>
      </div>
    </KeptForm>
  );
}
