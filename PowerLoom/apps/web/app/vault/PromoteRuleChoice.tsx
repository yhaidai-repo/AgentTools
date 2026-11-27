"use client";

import type { PartChoice } from "@/lib/promoteChoices";
import type { PromoteCandidate } from "@/models/PromoteCandidate";

interface PromoteRuleChoiceProps {
  rule: PromoteCandidate;
  choice: PartChoice;
  onChange: (choice: PartChoice) => void;
}

export function PromoteRuleChoice({ rule, choice, onChange }: PromoteRuleChoiceProps) {
  const name = `part-${rule.repo}-${rule.id}`;

  return (
    <fieldset className="promote-rule">
      <legend>{rule.repo} {rule.id} {rule.title}</legend>
      <label>
        <input type="radio" name={name} checked={!choice.keepsPart} onChange={() => onChange({ ...choice, keepsPart: false })} />
        Retire this copy
      </label>
      <label>
        <input type="radio" name={name} checked={choice.keepsPart} onChange={() => onChange({ ...choice, keepsPart: true })} />
        Keep a part that only {rule.repo} needs
      </label>
      {choice.keepsPart && (
        <label>
          What stays in {rule.repo}
          <input type="text" required value={choice.repoPart} onChange={(event) => onChange({ ...choice, repoPart: event.target.value })} />
        </label>
      )}
    </fieldset>
  );
}
