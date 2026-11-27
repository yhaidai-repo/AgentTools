"use client";

import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import type { RetireTarget } from "@/models/RetireTarget";
import type { RuleChoice } from "@/models/RuleChoice";
import { retireRuleServerAction } from "./codeRuleActions";

interface RetireRuleDialogProps {
  rule: RetireTarget;
  replacements: RuleChoice[];
  onDone: (message: string) => void;
  onCancel: () => void;
}

export function RetireRuleDialog({ rule, replacements, onDone, onCancel }: RetireRuleDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState("");
  const [replacedBy, setReplacedBy] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    startTransition(async () => {
      const result = await retireRuleServerAction({ repo: rule.repo, id: rule.id, reason: reason.trim(), replacedBy: replacedBy || null });

      setError(result.ok ? null : result.message);

      if (result.ok) {
        onDone(result.message);
      }
    });
  }

  return (
    <dialog ref={dialog} className="modal" onCancel={onCancel}>
      <form method="dialog" className="finish-form code-rule-form" onSubmit={onSubmit}>
        <h2>Retire {rule.id}?</h2>
        <p className="muted">{rule.title}</p>
        <label>
          Why is it no longer needed?
          <input type="text" required value={reason} onChange={(event) => setReason(event.target.value)} />
        </label>
        <label>
          Replaced by
          <select value={replacedBy} onChange={(event) => setReplacedBy(event.target.value)}>
            <option value="">Nothing – it no longer applies</option>
            {replacements.map((choice) => <option key={choice.id} value={choice.id}>{choice.id} {choice.title}</option>)}
          </select>
        </label>
        <p className="muted">Agents stop following it. It stays in the note, marked retired, and its number is never reused.</p>
        {error && <p className="result-error" role="alert">{error}</p>}
        <p className="actions">
          <button type="submit" className="danger" disabled={reason.trim() === "" || isPending}>{isPending ? "Retiring…" : "Retire rule"}</button>
          <button type="button" className="secondary" onClick={onCancel} disabled={isPending}>Keep rule</button>
        </p>
      </form>
    </dialog>
  );
}
