"use client";

import { useState, useTransition } from "react";
import { openDashboardAction } from "./devHubActions";

// Opens the stack's Aspire dashboard in a new tab, signed in; says why when DevHub has no link for it. The tab opens inside
// the click, which browsers allow; aspire ps may take longer than a click's permission to open one lasts, so the address
// follows once DevHub answers.
export function DashboardButton({ project }: { project: string }) {
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);

  function open() {
    const tab = window.open("", "_blank");

    startTransition(async () => {
      const link = await openDashboardAction(project);

      setMessage(link.message ?? null);
      showDashboard(tab, link.url);
    });
  }

  return (
    <>
      <button type="button" className="secondary small" disabled={isPending} aria-label="Aspire dashboard (opens in a new tab)" onClick={open}>Aspire dashboard ↗</button>
      {message && <p className="hint text-error devhub-stack-message">{message}</p>}
    </>
  );
}

function showDashboard(tab: Window | null, url: string | undefined) {
  if (!url) {
    tab?.close();

    return;
  }

  if (!tab) {
    window.open(url, "_blank", "noopener");

    return;
  }

  tab.opener = null;
  tab.location.href = url;
}
