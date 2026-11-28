"use client";

import { timeText } from "../lib/localTime";
import type { TimeStyle } from "../models/TimeStyle";
import { useIsHydrated } from "./useIsHydrated";

// A moment in the viewer's time zone, for places that take only text (an SVG label or tooltip); elsewhere use LocalTime.
export function useTimeText(date: Date | string, style: TimeStyle): string {
  const isHydrated = useIsHydrated();

  return timeText(new Date(date), style, isHydrated);
}
