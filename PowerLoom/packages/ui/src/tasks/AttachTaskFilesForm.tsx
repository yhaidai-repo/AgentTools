"use client";

import { useActionState } from "react";
import { FileInput } from "../components/FileInput";
import { KeptForm } from "../components/KeptForm";
import type { ActionResult } from "../models/ActionResult";
import type { FormAction } from "../models/FormAction";

// Files for an agent task that is still to do (user decision 2026-11-06): stored on the task, read by its agent. They are
// attached as soon as they are picked, pasted or dropped: there is no second button.
export function AttachTaskFilesForm({ action: attachTaskFiles, adoId, itemId, accept }: { action: FormAction; adoId: number | null; itemId: string; accept: string }) {
  const [result, action, isPending] = useActionState<ActionResult | null, FormData>(attachTaskFiles, null);

  return (
    <KeptForm action={action} clearOn={result} className="answer-form">
      <input type="hidden" name="adoId" value={adoId ?? ""} />
      <input type="hidden" name="itemId" value={itemId} />
      <FileInput name="file" accept={accept} required onChosen={(form) => form.requestSubmit()} />
      <div className="actions">
        {isPending && <span className="muted">Attaching…</span>}
        {result && <span className={result.ok ? "result-ok" : "result-error"}>{result.message}</span>}
      </div>
    </KeptForm>
  );
}
