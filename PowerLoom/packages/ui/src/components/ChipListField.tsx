"use client";

import { useId, useState, type KeyboardEvent } from "react";
import { addChips } from "../lib/chipList";
import type { ChipRules } from "../models/ChipRules";
import type { LockedChip } from "../models/LockedChip";

interface ChipListFieldProps {
  /** The form field: one hidden input holding the chips one per line. */
  name: string;
  label: string;
  /** The saved list. The caller keys the field by it, so a save shows the list as the server kept it. */
  values: string[];
  rules: ChipRules;
  /** The + button's accessible name, e.g. "Add address". */
  addLabel: string;
  placeholder?: string;
  /** Shown while there is no chip. */
  empty?: string;
  locked?: LockedChip[];
}

// A list edited as chips: × removes one, the entry and + (or Enter, or a comma) add what was typed or pasted.
export function ChipListField({ name, label, values, rules, addLabel, placeholder, empty, locked = [] }: ChipListFieldProps) {
  const [chips, setChips] = useState(values);
  const [entry, setEntry] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const problemId = useId();
  const hasChips = chips.length > 0 || locked.length > 0;

  function add(): void {
    const added = addChips(chips, entry, rules);

    setChips(added.chips);
    setEntry(added.rest);
    setProblem(added.problem);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault();
      add();

      return;
    }

    if (event.key === "Backspace" && entry === "" && chips.length > 0) {
      setChips(chips.slice(0, -1));
    }
  }

  function onEntryChange(text: string): void {
    setEntry(text);
    setProblem(null);
  }

  return (
    <div className="field chip-field">
      <span className="field-label">{label}</span>
      <input type="hidden" name={name} value={chips.join("\n")} />
      {hasChips ? (
        <ul className="chip-field-list" aria-label={label}>
          {locked.map((chip) => <li key={chip.value} className="chip-field-chip locked" title={`From ${chip.note}: change it there`}>{chip.value}<small>{chip.note}</small></li>)}
          {chips.map((chip) => (
            <li key={chip} className="chip-field-chip">
              {chip}
              <button type="button" className="chip-field-remove" onClick={() => setChips(chips.filter((other) => other !== chip))} aria-label={`Remove ${chip}`}>×</button>
            </li>
          ))}
        </ul>
      ) : empty && <p className="hint">{empty}</p>}
      <div className="chip-field-entry">
        <input value={entry} onChange={(event) => onEntryChange(event.target.value)} onKeyDown={onKeyDown} placeholder={placeholder} aria-label={addLabel} aria-invalid={problem !== null} aria-describedby={problem ? problemId : undefined} spellCheck={false} autoComplete="off" />
        <button type="button" className="secondary chip-field-add" onClick={add} disabled={entry.trim() === ""} aria-label={addLabel} title={addLabel}>+</button>
      </div>
      {problem && <p id={problemId} className="field-problem">{problem}</p>}
    </div>
  );
}
