"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { FileInput } from "../components/FileInput";
import { KeptForm } from "../components/KeptForm";
import { attachProblemOf } from "../lib/attachLimit";
import { hasJustFinished } from "../lib/finishedAction";
import type { ActionResult } from "../models/ActionResult";
import type { FormAction } from "../models/FormAction";

// Files for an agent task that is still to do (user decision 2026-11-06): stored on the task, read by its agent. They are
// attached as soon as they are picked, pasted or dropped: there is no second button. Nothing more is taken while an attach
// runs, the files that are too big together are refused here with the reason, and after an attach ends (done, refused or failed) the
// picked files are cleared, so the next pick never sends the old ones again.
export function AttachTaskFilesForm({ action: attachTaskFiles, adoId, itemId, accept }: { action: FormAction; adoId: number | null; itemId: string; accept: string }) {
  const [result, action, isPending] = useActionState<ActionResult | null, FormData>(attachTaskFiles, null);
  const [problem, setProblem] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);

  const wasPending = useRef(false);

  // When an attach ends, whatever came back (even nothing, when the action threw), the picked files go: the next pick never sends them again.
  useEffect(() => {
    if (hasJustFinished(wasPending.current, isPending)) {
      form.current?.reset();
    }

    wasPending.current = isPending;
  }, [isPending]);

  const attachChosen = (chosenIn: HTMLFormElement) => {
    const files = new FormData(chosenIn).getAll("file").filter((entry): entry is File => entry instanceof File);
    const tooBig = attachProblemOf(files);

    setProblem(tooBig);

    if (tooBig === null) {
      chosenIn.requestSubmit();
    } else {
      chosenIn.reset();
    }
  };

  return (
    <KeptForm ref={form} action={action} className="answer-form">
      <input type="hidden" name="adoId" value={adoId ?? ""} />
      <input type="hidden" name="itemId" value={itemId} />
      <FileInput name="file" accept={accept} required disabled={isPending} onChosen={attachChosen} />
      <div className="actions">
        {isPending && <span className="muted">Attaching…</span>}
        {problem && !isPending && <span className="result-error">{problem}</span>}
        {result && !problem && !isPending && <span className={result.ok ? "result-ok" : "result-error"}>{result.message}</span>}
      </div>
    </KeptForm>
  );
}
