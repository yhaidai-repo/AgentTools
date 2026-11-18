"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import { ResultLine, KeptForm } from "@powerloom/ui";
import type { ActionResult } from "@powerloom/ui";
import type { SqlConnectionActions } from "@/models/SqlConnectionActions";

interface AddSqlConnectionFormProps {
  actions: SqlConnectionActions;
  /** The line under the connection string's label. */
  hint: string;
  placeholder: string;
  namePlaceholder: string;
  /** Local Mongo: left empty, PowerLoom starts a server instead of taking a string. */
  isStringOptional?: boolean;
}

// Folded until wanted (user decision 2026-10-18). The string is written once and never shown again (like the ADO
// token). Test checks the typed string without saving; it isn't a form action, since React clears a form after one and
// the string would have to be typed again.
export function AddSqlConnectionForm({ actions, hint, placeholder, namePlaceholder, isStringOptional = false }: AddSqlConnectionFormProps) {
  const form = useRef<HTMLFormElement>(null);
  const [addResult, addAction, isAdding] = useActionState<ActionResult | null, FormData>(actions.add, null);
  const [testResult, setTestResult] = useState<ActionResult | null>(null);
  const [isTesting, startTest] = useTransition();

  return (
    <details className="add-form">
      <summary>+ Add a connection</summary>
      <KeptForm ref={form} action={addAction} clearOn={addResult}>
        <div className="field-grid">
          <label className="field"><span>Name<small>agents pick the connection by it: letters, digits, _ and -</small></span><input name="name" placeholder={namePlaceholder} maxLength={40} required /></label>
          <label className="field"><span>Connection string<small>{hint}</small></span><input name="connectionString" type="password" autoComplete="new-password" placeholder={placeholder} required={!isStringOptional} /></label>
        </div>
        <div className="actions">
          {actions.test && <button type="button" disabled={isTesting} className="secondary" onClick={() => startTest(async () => setTestResult(await actions.test!(null, new FormData(form.current!))))}>{isTesting ? "Testing…" : "Test"}</button>}
          <button type="submit" disabled={isAdding}>{isAdding ? "Adding…" : "Add connection"}</button>
          <ResultLine result={testResult} />
          <ResultLine result={addResult} />
        </div>
      </KeptForm>
    </details>
  );
}
