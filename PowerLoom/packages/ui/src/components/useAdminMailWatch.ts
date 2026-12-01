"use client";

import type { AdminMailNotice, AdminMailNotices } from "@powerloom/core";
import { useEffect, useState } from "react";

const POLL_MS = 60_000;

export interface AdminMailWatch {
  /** The latest unseen mail from the admin address; null when there is none. */
  latest: AdminMailNotice | null;
  /** How many more unseen ones there are behind the latest. */
  more: number;
  dismiss: () => Promise<void>;
}

// The admin mail card's state: it asks its app's /api/notifications every minute (only while the tab is visible), like the update
// popup asks /api/update, and again when the vault changes. A failed answer keeps what was shown. `dismissNotification`: the app's server action.
export function useAdminMailWatch(vault: string | null, dismissNotification: (id: number) => Promise<void>): AdminMailWatch {
  const [notices, setNotices] = useState<AdminMailNotices | null>(null);

  useEffect(() => {
    setNotices(null);

    return vault ? pollNotices(setNotices) : undefined;
  }, [vault]);

  const latest = notices?.items[0] ?? null;
  const more = notices && latest ? Math.max(0, notices.total - 1) : 0;

  const dismiss = async () => {
    if (!latest) {
      return;
    }

    await dismissAnswer(dismissNotification, latest.id);
    setNotices(await fetchNotices() ?? notices);
  };

  return { latest, more, dismiss };
}

function pollNotices(onNotices: (notices: AdminMailNotices) => void): () => void {
  let isStopped = false;

  const poll = async () => {
    if (document.visibilityState !== "visible") {
      return;
    }

    const next = await fetchNotices();

    if (next && !isStopped) {
      onNotices(next);
    }
  };

  void poll();
  const timer = setInterval(poll, POLL_MS);

  return () => {
    isStopped = true;
    clearInterval(timer);
  };
}

// Null while the app or PowerLoom restarts.
async function fetchNotices(): Promise<AdminMailNotices | null> {
  try {
    const response = await fetch("/api/notifications", { cache: "no-store" });

    return response.ok ? ((await response.json()) as { notices: AdminMailNotices | null }).notices : null;
  } catch {
    return null;
  }
}

async function dismissAnswer(dismissNotification: (id: number) => Promise<void>, id: number): Promise<void> {
  try {
    await dismissNotification(id);
  } catch {
    // The card stays; the next look at the list shows it again.
  }
}
