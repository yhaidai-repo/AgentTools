"use client";

import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { isPromoteComplete, promoteChoicesOf, promoteKeyOf, promoteRefsOf, type PartChoice } from "@/lib/promoteChoices";
import type { PromoteCandidate } from "@/models/PromoteCandidate";
import { promoteRulesServerAction } from "./codeRuleActions";
import { PromoteRuleChoice } from "./PromoteRuleChoice";

interface PromoteRulesDialogProps {
  rules: PromoteCandidate[];
  categories: string[];
  onDone: (message: string) => void;
  onCancel: () => void;
}

export function PromoteRulesDialog({ rules, categories, onDone, onCancel }: PromoteRulesDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const first = rules[0];
  const [rule, setRule] = useState(first.title);
  const [appliesTo, setAppliesTo] = useState(first.appliesTo);
  const [why, setWhy] = useState(first.why);
  const [category, setCategory] = useState(first.category);
  const [choices, setChoices] = useState<Record<string, PartChoice>>(() => promoteChoicesOf(rules));
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const isComplete = isPromoteComplete({ rule, appliesTo, why, category }, rules, choices);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    startTransition(async () => {
      const result = await promoteRulesServerAction({ category, rule: rule.trim(), appliesTo: appliesTo.trim(), why: why.trim(), rules: promoteRefsOf(rules, choices) });

      setError(result.ok ? null : result.message);

      if (result.ok) {
        onDone(result.message);
      }
    });
  }

  return (
    <dialog ref={dialog} className="modal" onCancel={onCancel}>
      <form method="dialog" className="dialog-form code-rule-form" onSubmit={onSubmit}>
        <h2>Make one global rule from {rules.length} repo {rules.length === 1 ? "rule" : "rules"}</h2>
        <label>
          Global rule
          <input type="text" required value={rule} onChange={(event) => setRule(event.target.value)} />
        </label>
        <label>
          Applies to
          <input type="text" required value={appliesTo} onChange={(event) => setAppliesTo(event.target.value)} />
        </label>
        <label>
          Why
          <input type="text" required value={why} onChange={(event) => setWhy(event.target.value)} />
        </label>
        <label>
          Category
          <select value={category} onChange={(event) => setCategory(event.target.value)}>
            {categories.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
        {rules.map((candidate) => <PromoteRuleChoice key={promoteKeyOf(candidate)} rule={candidate} choice={choices[promoteKeyOf(candidate)]} onChange={(next) => setChoices({ ...choices, [promoteKeyOf(candidate)]: next })} />)}
        <p className="muted">The global rule gets the next GR number and the sources of these rules. Agents stop following a retired copy.</p>
        {error && <p className="result-error" role="alert">{error}</p>}
        <p className="actions">
          <button type="submit" disabled={!isComplete || isPending}>{isPending ? "Making…" : "Make global rule"}</button>
          <button type="button" className="secondary" onClick={onCancel} disabled={isPending}>Cancel</button>
        </p>
      </form>
    </dialog>
  );
}
