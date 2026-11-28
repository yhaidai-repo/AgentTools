"use client";

import { useTimeText } from "./useTimeText";

// The exact date and time for a tooltip: in the viewer's time zone, in labelled UTC until the page runs in the browser.
export function useExactTime(date: Date | string | null): string | undefined {
  const exact = useTimeText(date || new Date(0), "date-time");

  return date ? exact : undefined;
}
