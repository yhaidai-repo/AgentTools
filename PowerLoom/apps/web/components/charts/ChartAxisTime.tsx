"use client";

import { useTimeText } from "@powerloom/ui";

export function ChartAxisTime({ at }: { at: string }) {
  const clock = useTimeText(at, "clock");

  return <>{clock}</>;
}
