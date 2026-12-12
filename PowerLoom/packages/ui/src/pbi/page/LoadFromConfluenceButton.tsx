"use client";

import { useState, useTransition } from "react";
import type { PbiPageActions } from "../../models/PbiPageActions";

interface LoadFromConfluenceButtonProps {
  adoId: number;
  url: string;
  action: PbiPageActions["loadFromConfluence"];
}

// For a linked Confluence page agents can't read yet: the worker fetches it now.
export function LoadFromConfluenceButton({ adoId, url, action }: LoadFromConfluenceButtonProps) {
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function onLoad() {
    startTransition(async () => {
      setMessage((await action(adoId, url)).message);
    });
  }

  return (
    <span className="actions">
      <button type="button" className="secondary" onClick={onLoad} disabled={isPending}>{isPending ? "Asking…" : "Load from Confluence"}</button>
      {message && <span className="muted">{message}</span>}
    </span>
  );
}
