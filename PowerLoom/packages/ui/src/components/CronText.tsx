"use client";

import React from "react";
import { cronText, localReading, zonedCronText } from "../lib/cronText";
import { useIsHydrated } from "./useIsHydrated";

// A cron in words: one kept in UTC with its time of day on the viewer's clock, one with a time zone of its own on that zone's clock.
export function CronText({ cron, zoneNote, timeZone }: { cron: string; zoneNote?: string; timeZone?: string | null }) {
  const isHydrated = useIsHydrated();

  if (timeZone) {
    return <>{zonedCronText(cron, timeZone)}</>;
  }

  return <>{isHydrated ? cronText(cron, localReading(new Date(), zoneNote)) : cronText(cron)}</>;
}
