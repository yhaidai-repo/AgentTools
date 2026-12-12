"use client";

import { useActionState } from "react";
import { KeptForm } from "../../components/KeptForm";
import type { ActionResult } from "../../models/ActionResult";
import type { FormAction } from "../../models/FormAction";

// A useful Confluence page as an attachment that is a link instead of a file (user decision 2026-10-02).
export function ConfluenceLinkForm({ adoId, action }: { adoId: number; action: FormAction }) {
  const [result, dispatch, isPending] = useActionState<ActionResult | null, FormData>(action, null);

  return (
    <KeptForm action={dispatch} clearOn={result} className="toolbar">
      <input type="hidden" name="adoId" value={adoId} />
      <input name="url" placeholder="or a Confluence page link" aria-label="Confluence page link" required />
      <input name="why" placeholder="Why it helps" aria-label="Why it helps" />
      <button type="submit" disabled={isPending}>{isPending ? "Adding…" : "Add link"}</button>
      {result && <span className={result.ok ? "result-ok" : "result-error"}>{result.message}</span>}
    </KeptForm>
  );
}
