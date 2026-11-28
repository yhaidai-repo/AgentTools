"use client";

import { useSyncExternalStore } from "react";

const subscribeToNothing = () => () => {};

// False while the server renders and while React takes over its HTML, true right after. Only a text that changes then
// reaches the page: React keeps the server's text where the takeover renders another one, also under suppressHydrationWarning.
export function useIsHydrated(): boolean {
  return useSyncExternalStore(subscribeToNothing, () => true, () => false);
}
