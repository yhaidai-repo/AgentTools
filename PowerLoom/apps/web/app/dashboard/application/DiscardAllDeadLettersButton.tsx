"use client";

import { useState, useTransition } from "react";
import { confirmDialog } from "@powerloom/ui";
import { discardAllDeadLetters } from "./deadLetterActions";
import { deadLetterCountText } from "./deadLetterCount";

export function DiscardAllDeadLettersButton({ total }: { total: number }) {
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  async function onDiscardAll() {
    const isConfirmed = await confirmDialog({ title: `Discard ${deadLetterCountText(total)}?`, message: "Every dead letter is dropped for good: what those messages would have done never happens, and none can be replayed afterwards.", confirmLabel: "Discard all", isDanger: true });

    if (!isConfirmed) {
      return;
    }

    startTransition(async () => setResult(await discardAllDeadLetters()));
  }

  return (
    <span className="toolbar">
      <button type="button" className="secondary" onClick={onDiscardAll} disabled={total === 0 || isPending}>{isPending ? "Discarding…" : "Discard all"}</button>
      {result && <span className={result.ok ? "result-ok" : "result-error"}>{result.message}</span>}
    </span>
  );
}
