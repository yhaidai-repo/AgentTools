"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

const POLL_MS = 5000;
const RUNNING_RUNS_URL = "/api/running-runs";

// Re-renders the page once when a run starts or ends in the vault, and only then: it asks for the ids of the runs in
// progress and compares them with the ones the page was drawn with. Quiet while the tab is hidden.
export function RunWatchClient({ drawnWith, url = RUNNING_RUNS_URL }: { drawnWith: number[]; url?: string }) {
  const router = useRouter();

  useEffect(() => {
    const timer = setInterval(() => refreshWhenRunsChanged(url, drawnWith, () => router.refresh()), POLL_MS);

    return () => clearInterval(timer);
  }, [drawnWith, router, url]);

  return null;
}

async function refreshWhenRunsChanged(url: string, drawnWith: number[], refresh: () => void): Promise<void> {
  if (document.visibilityState !== "visible") {
    return;
  }

  const current = await fetchRunningIds(url);

  if (current !== null && current.join(",") !== drawnWith.join(",")) {
    refresh();
  }
}

async function fetchRunningIds(url: string): Promise<number[] | null> {
  try {
    const response = await fetch(url, { cache: "no-store" });

    return response.ok ? ((await response.json()) as { ids: number[] }).ids : null;
  } catch {
    return null;
  }
}
