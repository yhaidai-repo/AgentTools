"use client";

import React from "react";
import { formatAge } from "../lib/format";
import { useExactTime } from "./useExactTime";

// "3d ago", counted in the viewer's browser; the exact local time shows on hover.
export function TimeAgo({ date }: { date: Date | string | null }) {
  const exact = useExactTime(date);

  if (!date) {
    return <>–</>;
  }

  const value = new Date(date);

  return <time dateTime={value.toISOString()} title={exact} suppressHydrationWarning>{formatAge(Date.now() - value.getTime())} ago</time>;
}
