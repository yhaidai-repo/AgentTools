"use client";

import React from "react";
import { cronText, localReading } from "../lib/cronText";
import { useIsHydrated } from "./useIsHydrated";

// A cron (kept in UTC) in words, its time of day on the viewer's clock.
export function CronText({ cron }: { cron: string }) {
  const isHydrated = useIsHydrated();

  return <>{isHydrated ? cronText(cron, localReading(new Date())) : cronText(cron)}</>;
}
