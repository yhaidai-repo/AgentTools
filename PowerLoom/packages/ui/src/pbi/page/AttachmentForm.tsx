"use client";

import { useActionState } from "react";
import { FileInput } from "../../components/FileInput";
import { KeptForm } from "../../components/KeptForm";
import type { ActionResult } from "../../models/ActionResult";
import type { FormAction } from "../../models/FormAction";

interface AttachmentFormProps {
  adoId: number;
  accept: string;
  action: FormAction;
}

// Any document useful for the PBI. The content of a linked document is uploaded on its "Attach the content" task's page,
// which closes the task (user decision 2026-10-02).
export function AttachmentForm({ adoId, accept, action }: AttachmentFormProps) {
  const [result, dispatch, isPending] = useActionState<ActionResult | null, FormData>(action, null);

  return (
    <KeptForm action={dispatch} clearOn={result} className="toolbar">
      <input type="hidden" name="adoId" value={adoId} />
      <FileInput name="file" accept={accept} required />
      <button type="submit" disabled={isPending}>{isPending ? "Uploading…" : "Add attachment"}</button>
      {result && <span className={result.ok ? "result-ok" : "result-error"}>{result.message}</span>}
    </KeptForm>
  );
}
