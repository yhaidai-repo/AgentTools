"use client";

import React, { useState } from "react";
import { NextRuns } from "../schedule/NextRuns";
import { ScheduleWords } from "../schedule/ScheduleWords";
import { CronText } from "./CronText";

// A schedule's cron with the same schedule in words under it (user decision 2026-10-18), posted as `name`. The input and
// its words are one part, so a field grid lines the input up with the controls beside it. With a `timeZone` the cron is read in it, not as UTC.
export function CronField({ label, value, name = "cron", hint, required = true, placeholder, timeZone = null, onChange }: { label: string; value: string; name?: string; hint?: string; required?: boolean; placeholder?: string; timeZone?: string | null; onChange?: (cron: string) => void }) {
  const [cron, setCron] = useState(value);

  function change(next: string) {
    setCron(next);
    onChange?.(next);
  }

  return (
    <label className="field">
      <span>{label}{hint && <small>{hint}</small>}</span>
      <span className="cron-control">
        <input name={name} value={cron} onChange={(event) => change(event.target.value)} required={required} placeholder={placeholder} />
        {cron.trim() !== "" && <span className="cron-words">{timeZone ? <ScheduleWords cron={cron.trim()} timeZone={timeZone} /> : <CronText cron={cron.trim()} />}</span>}
        {cron.trim() !== "" && <NextRuns cron={cron.trim()} timeZone={timeZone ?? "UTC"} />}
      </span>
    </label>
  );
}
