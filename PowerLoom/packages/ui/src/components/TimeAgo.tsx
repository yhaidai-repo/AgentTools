"use client";

import React from "react";
import { formatAge } from "../lib/format";
import { useExactTime } from "./useExactTime";

// "3d ago", counted in the viewer's browser; the exact local time shows on hover, after what the time is when a label
// names it ("Last activity: …").
export function TimeAgo({ date, label }: { date: Date | string | null; label?: string }) {
  const exact = useExactTime(date);

  if (!date) {
    return <>–</>;
  }

  const value = new Date(date);

  return <time dateTime={value.toISOString()} title={label && exact ? `${label}: ${exact}` : exact} suppressHydrationWarning>{formatAge(Date.now() - value.getTime())} ago</time>;
}
