"use client";

import { useEffect, useState } from "react";
import { currentZoneName, TimeZoneSelect, type TimeZoneChoice } from "@powerloom/ui";
import { timeZoneLabel } from "./timeZoneLabel";

// The work hours' time zone as a select of every IANA zone (the server lists them, so both renders match). When this
// browser's zone is another listed one, a quiet line under the select names it and one click picks it. While the vault chose none, the zone
// in effect is this PC's and the label says so, until another zone is picked.
export function TimeZoneField({ saved, fromThisPc, choices }: { saved: string; fromThisPc: boolean; choices: TimeZoneChoice[] }) {
  const savedZone = currentZoneName(saved);
  const [zone, setZone] = useState(savedZone);
  const [browserZone, setBrowserZone] = useState<string | null>(null);
  const offersBrowserZone = browserZone !== null && browserZone !== zone && choices.some((choice) => choice.value === browserZone);

  // Read after the first render: the server can't know the browser's zone, and browsers name some zones the old way.
  useEffect(() => setBrowserZone(currentZoneName(Intl.DateTimeFormat().resolvedOptions().timeZone)), []);

  return (
    <label className="field time-zone-field">
      <span>{timeZoneLabel(zone, savedZone, fromThisPc)}</span>
      <TimeZoneSelect name="timeZone" value={zone} choices={choices} onChange={setZone} required />
      {offersBrowserZone && <span className="field-hint">This browser is on {browserZone}. <button type="button" className="link-button" onClick={() => setZone(browserZone)}>Use it</button></span>}
    </label>
  );
}
