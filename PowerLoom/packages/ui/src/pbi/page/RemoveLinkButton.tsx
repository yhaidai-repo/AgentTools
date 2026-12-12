"use client";

import { useState, useTransition } from "react";
import type { PbiPageActions } from "../../models/PbiPageActions";

interface RemoveLinkButtonProps {
  adoId: number;
  url: string;
  action: PbiPageActions["removeConfluenceLink"];
}

export function RemoveLinkButton({ adoId, url, action }: RemoveLinkButtonProps) {
  const [problem, setProblem] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function onRemove() {
    startTransition(async () => {
      const result = await action(adoId, url);

      setProblem(result.ok ? null : result.message);
    });
  }

  return (
    <>
      <button type="button" className="secondary" disabled={isPending} onClick={onRemove}>{isPending ? "Removing…" : "Remove"}</button>
      {problem && <span className="result-error">{problem}</span>}
    </>
  );
}
