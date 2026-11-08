"use client";

import { useActionState } from "react";
import { KeptForm, ResultLine } from "@powerloom/ui";
import type { ActionResult } from "@powerloom/ui";
import type { OperationField } from "@/models/OperationField";
import { OperationInput } from "./OperationInput";
import { saveOperationsAction } from "./operationsActions";

// One global operational setting as a compact row inside another card: its label with a tag for the scope, the input, its
// hint and its own Save. A separate form, since it saves for the whole PowerLoom while the card around it is per vault.
export function OperationRowForm({ field, tag }: { field: OperationField; tag: string }) {
  const [result, action, isSaving] = useActionState<ActionResult | null, FormData>(saveOperationsAction, null);

  return (
    <KeptForm action={action} className="setting-row">
      <label>
        <span className="setting-row-label">{field.label}<span className="scope-tag">{tag}</span></span>
        <OperationInput field={field} />
        <small>{field.hint}</small>
      </label>
      <ResultLine result={result} />
      <button type="submit" disabled={isSaving}>{isSaving ? "Saving…" : "Save"}</button>
    </KeptForm>
  );
}
