"use client";

import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import type { TestCaseRow } from "@/models/TestCaseRow";
import { retireTestCaseServerAction } from "./testCaseActions";

interface RetireCaseDialogProps {
  testCase: TestCaseRow;
  onDone: (message: string) => void;
  onCancel: () => void;
}

export function RetireCaseDialog({ testCase, onDone, onCancel }: RetireCaseDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    startTransition(async () => {
      const result = await retireTestCaseServerAction({ repo: testCase.repo, id: testCase.id, reason: reason.trim() });

      setError(result.ok ? null : result.message);

      if (result.ok) {
        onDone(result.message);
      }
    });
  }

  return (
    <dialog ref={dialog} className="modal" onCancel={onCancel}>
      <form method="dialog" className="dialog-form code-rule-form" onSubmit={onSubmit}>
        <h2>Retire {testCase.id}?</h2>
        <p className="muted">{testCase.title}</p>
        <label>
          Why is it no longer needed?
          <input type="text" required value={reason} onChange={(event) => setReason(event.target.value)} />
        </label>
        <p className="muted">Regression runs skip it. It stays in the note, marked retired, and its number is never reused.</p>
        {error && <p className="result-error" role="alert">{error}</p>}
        <p className="actions">
          <button type="submit" className="danger" disabled={reason.trim() === "" || isPending}>{isPending ? "Retiring…" : "Retire case"}</button>
          <button type="button" className="secondary" onClick={onCancel} disabled={isPending}>Keep case</button>
        </p>
      </form>
    </dialog>
  );
}
