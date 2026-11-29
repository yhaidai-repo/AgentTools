"use client";

import { useSyncExternalStore } from "react";
import { browserTimeZone } from "@powerloom/core/src/schedulePreset";

const subscribe = () => () => undefined;

/** This browser's time zone; null while the page is rendered on the server, so the server and the first client render agree. */
export function useBrowserTimeZone(): string | null {
  return useSyncExternalStore(subscribe, browserTimeZone, () => null);
}
