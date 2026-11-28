"use client";

import React from "react";
import { nextUtcTime, timeText } from "../lib/localTime";
import { LocalTime } from "./LocalTime";
import { useIsHydrated } from "./useIsHydrated";

// A daily time PowerLoom keeps in UTC, as the viewer's clock reads its next occurrence.
export function DailyUtcClock({ utcHour }: { utcHour: number }) {
  const isHydrated = useIsHydrated();
  const next = nextUtcTime(utcHour, 0, new Date());
  const utc = timeText(next, "clock", false);

  if (!isHydrated) {
    return <>{utc}</>;
  }

  return <><LocalTime date={next} shows="clock" /> your time ({utc})</>;
}
