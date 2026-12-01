"use client";

import { useEffect, useState } from "react";
import { currentZoneName, TimeZoneSelect, type TimeZoneChoice } from "@powerloom/ui";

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
      <TimeZoneSelect name="timeZone" value={zone} choices={choices} onChange={setZone} required />
      {offersBrowserZone && <span className="field-hint">This browser is on {browserZone}. <button type="button" className="link-button" onClick={() => setZone(browserZone)}>Use it</button></span>}
    </label>
  );
}
