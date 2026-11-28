"use client";

import { useActionState, useEffect, useState } from "react";
import type { WorkHours } from "@powerloom/core";
import { KeptForm, ResultLine, SettingsHead } from "@powerloom/ui";
import type { ActionResult } from "@powerloom/ui";
import { saveWorkHoursAction } from "./actions";

// In ISO order: Monday is day 1.
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// Configuration → Data → Work hours: the vault's working time, inside which the user's own stages of a task are planned.
export function WorkHoursForm({ settings, isSaved }: { settings: WorkHours; isSaved: boolean }) {
  const [result, action, isSaving] = useActionState<ActionResult | null, FormData>(saveWorkHoursAction, null);
  const timeZone = useOfferedTimeZone(settings.timeZone, isSaved);

  return (
    <KeptForm action={action} clearOn={result} className="panel settings-card">
      <SettingsHead title="Work hours" description="When you work in this vault: your own stages of a task are planned inside these hours." />
      <div className="settings-body">
        {!isSaved && <p className="quiet-line">Not saved yet: planning uses {settings.timeZone} until you save. The time zone below is your browser&apos;s.</p>}
        <div className="field-grid">
          <label className="field"><span>Time zone<small>IANA id, e.g. Europe/Kyiv</small></span><input key={timeZone} name="timeZone" defaultValue={timeZone} required /></label>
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

// While the vault saved no work hours, the form offers the browser's own time zone; the server can't know it.
function useOfferedTimeZone(stored: string, isSaved: boolean): string {
  const [timeZone, setTimeZone] = useState(stored);

  useEffect(() => {
    if (!isSaved) {
      setTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
    }
  }, [isSaved]);

  return timeZone;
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
