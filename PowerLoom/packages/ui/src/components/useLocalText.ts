"use client";

import { timeText } from "../lib/localTime";
import { replaceUtcStamps } from "../lib/utcStamps";
import { useIsHydrated } from "./useIsHydrated";

// PowerLoom's own message with its UTC stamps read in the viewer's time zone. The stored text stays UTC.
export function useLocalText(text: string): string {
  const isHydrated = useIsHydrated();

  return isHydrated ? replaceUtcStamps(text, (moment) => timeText(moment, "date-time", true)) : text;
}
