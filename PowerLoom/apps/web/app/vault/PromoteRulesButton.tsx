"use client";

import { useState } from "react";
import type { PromoteCandidate } from "@/models/PromoteCandidate";
import { PromoteRulesDialog } from "./PromoteRulesDialog";

interface PromoteRulesButtonProps {
  rules: PromoteCandidate[];
  categories: string[];
  onDone: (message: string) => void;
}

export function PromoteRulesButton({ rules, categories, onDone }: PromoteRulesButtonProps) {
  const [isOpen, setIsOpen] = useState(false);

  function done(message: string) {
    setIsOpen(false);
    onDone(message);
  }

  return (
    <>
      <button type="button" disabled={rules.length === 0} onClick={() => setIsOpen(true)}>Make global…</button>
      {isOpen && <PromoteRulesDialog rules={rules} categories={categories} onDone={done} onCancel={() => setIsOpen(false)} />}
    </>
  );
}
