"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useTransition } from "react";
import { isDocumentVisible } from "./chainedPoll";
import { canRefresh } from "./refreshGate";

// Re-renders the page from the server every few seconds while `active` (e.g. a run still going); opened details stay open.
// A hidden tab and a refresh still pending skip the tick; the tab refreshes once when it becomes visible again.
export function AutoRefresh({ active, intervalMs = 3000 }: { active: boolean; intervalMs?: number }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const isPendingRef = useRef(isPending);

  isPendingRef.current = isPending;

  useEffect(() => {
    if (!active) {
      return undefined;
    }

    const refresh = () => {
      if (canRefresh(isDocumentVisible(), isPendingRef.current)) {
        startTransition(() => router.refresh());
      }
    };

    const timer = setInterval(refresh, intervalMs);

    document.addEventListener("visibilitychange", refresh);

    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [active, intervalMs, router]);

  // A refresh time would only tick like a clock (user, 2026-10-18): the mark says "Live", the period is in its tooltip.
  return active ? <span className="live" title={`Refreshes every ${Math.round(intervalMs / 1000)} s`}>Live</span> : null;
}
