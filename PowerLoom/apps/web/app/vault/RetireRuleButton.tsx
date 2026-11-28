"use client";

import { useState } from "react";
import type { RetireTarget } from "@/models/RetireTarget";
import type { RuleChoice } from "@/models/RuleChoice";
import { RetireRuleDialog } from "./RetireRuleDialog";

interface RetireRuleButtonProps {
  rule: RetireTarget;
  replacements: RuleChoice[];
  onDone: (message: string) => void;
}

// The message goes to the table: once retired, the rule's row loses this button.
export function RetireRuleButton({ rule, replacements, onDone }: RetireRuleButtonProps) {
  const [isOpen, setIsOpen] = useState(false);

  function done(text: string) {
    setIsOpen(false);
    onDone(text);
  }

  return (
    <>
      <button type="button" className="link-button retire-button" aria-label={`Retire ${rule.id}`} onClick={() => setIsOpen(true)}>Retire</button>
      {isOpen && <RetireRuleDialog rule={rule} replacements={replacements} onDone={done} onCancel={() => setIsOpen(false)} />}
    </>
  );
}
