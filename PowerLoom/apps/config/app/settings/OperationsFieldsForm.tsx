"use client";

import { useActionState } from "react";
import { ResultLine, SettingsHead, KeptForm } from "@powerloom/ui";
import type { ActionResult } from "@powerloom/ui";
import type { OperationField } from "@/models/OperationField";
import { saveOperationsAction } from "./operationsActions";

interface OperationsFieldsFormProps {
  title: string;
  description: React.ReactNode;
  fields: OperationField[];
  /** Under the fields: how the values apply, or the state of what depends on them. */
  note?: React.ReactNode;
}

// A card for settings that are one value for the whole PowerLoom (they were once only env variables). A field left empty
// goes back to its .env default; every other field applies from the services' next read, with no restart.
export function OperationsFieldsForm({ title, description, fields, note }: OperationsFieldsFormProps) {
  const [result, action, isSaving] = useActionState<ActionResult | null, FormData>(saveOperationsAction, null);

  return (
    <KeptForm action={action} className="panel settings-card">
      <SettingsHead title={title} description={description} />
      <div className="settings-body field-grid">
        {fields.map((field) => (
          <label key={field.name} className="field">
            <span>{field.label}<small>{field.hint}</small></span>
            <input name={field.name} type={field.kind} min={field.min} max={field.max} defaultValue={field.value ?? ""} placeholder={field.placeholder ?? (field.fallback === null ? "" : `${field.fallback} (default)`)} />
          </label>
        ))}
      </div>
      <div className="settings-foot">
        {note && <span className="settings-note">{note}</span>}
        <ResultLine result={result} />
        <button type="submit" disabled={isSaving}>{isSaving ? "Saving…" : "Save"}</button>
      </div>
    </KeptForm>
  );
}
