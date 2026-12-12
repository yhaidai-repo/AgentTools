"use client";

import { useActionState, type ReactNode } from "react";
import { KeptForm } from "../../components/KeptForm";
import { useOnSaved } from "../../components/useOnSaved";
import type { ActionResult } from "../../models/ActionResult";
import type { FormAction } from "../../models/FormAction";

interface PbiBranchFormProps {
  adoId: number;
  /** The saved work branch; empty until planning names one on its first use. */
  branch: string;
  /** The saved base branch; empty for the repo's base. */
  base: string;
  /** A child item's base stays on the top of its parents: it has no base field. */
  hasBase: boolean;
  action: FormAction;
  /** Hidden fields the host's action needs (a task's id and step). */
  extraFields?: ReactNode;
  /** Told once each time a save went through. */
  onSaved?: (message: string) => void;
}

export function PbiBranchForm({ adoId, branch, base, hasBase, action, extraFields, onSaved }: PbiBranchFormProps) {
  const [result, dispatch, isSaving] = useActionState<ActionResult | null, FormData>(action, null);
  useOnSaved(result, onSaved);

  return (
    <KeptForm action={dispatch} className="close-item">
      <input type="hidden" name="adoId" value={adoId} />
      {extraFields}
      <input name="branch" defaultValue={branch} placeholder={`feature/${adoId}-short-title`} aria-label="Work branch" required />
      {hasBase && <input name="base" defaultValue={base} placeholder="Base branch (empty: the repo's base)" aria-label="Base branch" />}
      <div className="actions">
        <button type="submit" disabled={isSaving}>{isSaving ? "Saving…" : "Save branch"}</button>
        {result && <span className={result.ok ? "result-ok" : "result-error"}>{result.message}</span>}
      </div>
    </KeptForm>
  );
}
