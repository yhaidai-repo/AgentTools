"use client";

import { useActionState } from "react";
import type { WorkHours } from "@powerloom/core";
import { KeptForm, ResultLine, SettingsHead } from "@powerloom/ui";
import type { ActionResult } from "@powerloom/ui";
import type { TimeZoneChoice } from "@/models/TimeZoneChoice";
import { saveWorkHoursAction } from "./actions";
import { TimeZoneField } from "./TimeZoneField";

// In ISO order: Monday is day 1.
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// Configuration → Sync → Work hours: the vault's working time, inside which the user's own stages of a task are planned.
export function WorkHoursForm({ settings, timeZones }: { settings: WorkHours; timeZones: TimeZoneChoice[] }) {
  const [result, action, isSaving] = useActionState<ActionResult | null, FormData>(saveWorkHoursAction, null);

  return (
    <KeptForm action={action} clearOn={result} className="panel settings-card">
      <SettingsHead title="Work hours" description="When you work in this vault: your own stages of a task are planned inside these hours." />
      <div className="settings-body">
        <div className="field-grid">
          <TimeZoneField saved={settings.timeZone} choices={timeZones} />
          <label className="field"><span>Day starts</span><input name="start" type="time" defaultValue={settings.start} required /></label>
          <label className="field"><span>Day ends</span><input name="end" type="time" defaultValue={settings.end} required /></label>
        </div>
        <span className="field-label">Working days</span>
        <WeekdayChips checked={settings.days} />
      </div>
      <div className="settings-foot">
        <ResultLine result={result} />
        <button type="submit" disabled={isSaving}>{isSaving ? "Saving…" : "Save"}</button>
      </div>
    </KeptForm>
  );
}

function WeekdayChips({ checked }: { checked: number[] }) {
  return (
    <div className="repo-chips">
      {WEEKDAYS.map((name, index) => (
        <label key={name} className="repo-check">
          <input type="checkbox" name="days" value={index + 1} defaultChecked={checked.includes(index + 1)} />
          <span>{name}</span>
        </label>
      ))}
    </div>
  );
}
