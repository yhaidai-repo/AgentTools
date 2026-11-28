"use client";

import React from "react";
import { timeText } from "../lib/localTime";
import type { TimeStyle } from "../models/TimeStyle";
import { useExactTime } from "./useExactTime";
import { useIsHydrated } from "./useIsHydrated";

// A moment in the viewer's time zone; the exact local date and time shows on hover.
export function LocalTime({ date, shows = "date-time" }: { date: Date | string | null; shows?: TimeStyle }) {
  const isHydrated = useIsHydrated();
  const exact = useExactTime(date);

  if (!date) {
    return <>–</>;
  }

  const value = new Date(date);

  return <time dateTime={value.toISOString()} title={exact}>{timeText(value, shows, isHydrated)}</time>;
}
