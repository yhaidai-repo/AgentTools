"use client";

import { useEffect, useState } from "react";
import { currentZoneName } from "@/lib/timeZones";
import type { TimeZoneChoice } from "@/models/TimeZoneChoice";

// The work hours' time zone as a select of every IANA zone (the server lists them, so both renders match). When this
// browser's zone is another listed one, a quiet line under the select names it and one click picks it.
export function TimeZoneField({ saved, choices }: { saved: string; choices: TimeZoneChoice[] }) {
  const [zone, setZone] = useState(currentZoneName(saved));
  const [browserZone, setBrowserZone] = useState<string | null>(null);
  const offersBrowserZone = browserZone !== null && browserZone !== zone && choices.some((choice) => choice.value === browserZone);

  // Read after the first render: the server can't know the browser's zone, and browsers name some zones the old way.
  useEffect(() => setBrowserZone(currentZoneName(Intl.DateTimeFormat().resolvedOptions().timeZone)), []);

  return (
    <label className="field time-zone-field">
      <span>Time zone</span>
      <select name="timeZone" value={zone} onChange={(event) => setZone(event.target.value)} required>
        {choices.map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
      </select>
      {offersBrowserZone && <span className="field-hint">This browser is on {browserZone}. <button type="button" className="link-button" onClick={() => setZone(browserZone)}>Use it</button></span>}
    </label>
  );
}
