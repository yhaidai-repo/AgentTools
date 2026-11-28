"use client";

import { useTimeText } from "@powerloom/ui";

// An SVG tooltip takes one string, so the time can't be a LocalTime element.
export function ChartPointTitle({ at, detail }: { at: string; detail: string }) {
  const time = useTimeText(at, "date-time");

  return <title>{`${time} · ${detail}`}</title>;
}
