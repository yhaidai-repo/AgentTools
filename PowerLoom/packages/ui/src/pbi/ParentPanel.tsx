import type { PbiChoice } from "@powerloom/core/src/models/PbiChoice";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Field } from "../components/Field";
import { stepActiveChoice } from "../lib/stepActiveChoice";

const LIST_ID = "parent-choices";
const SEARCH_DELAY_MS = 200;
const WHOLE_NUMBER = /^\d+$/;

interface ParentPanelProps {
  /** The vault's PBIs whose title or id holds the text, newest first; blank text asks for the latest ones. */
  search: (text: string) => Promise<PbiChoice[]>;
}

// The optional parent: type a title fragment or an id, pick a PBI from the list (arrows and Enter pick, Esc closes); the
// chosen one shows as id and title, with × to clear it. The form posts its id as `parent`; a whole number typed and not
// picked posts as the id too (the server checks it), any other typed text posts nothing and says to pick from the list.
export function ParentPanel({ search }: ParentPanelProps) {
  const [chosen, setChosen] = useState<PbiChoice | null>(null);
  const [text, setText] = useState("");
  const [choices, setChoices] = useState<PbiChoice[]>([]);
  const [active, setActive] = useState(-1);
  const [isOpen, setIsOpen] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);
  const request = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typedId = WHOLE_NUMBER.test(text.trim()) ? text.trim() : "";
  const mustPick = text.trim() !== "" && typedId === "";

  useEffect(() => cancelSearch, []);

  // Only the answer to the last request shows: a slower earlier one is dropped.
  async function find(next: string) {
    request.current += 1;

    const sent = request.current;
    const found = await search(next).catch(() => null);

    if (sent !== request.current) {
      return;
    }

    setHasFailed(found === null);
    setChoices(found ?? []);
    setActive(-1);
    setIsOpen(true);
  }

  function cancelSearch() {
    request.current += 1;

    if (timer.current) {
      clearTimeout(timer.current);
    }
  }

  function onText(next: string) {
    cancelSearch();
    setText(next);
    timer.current = setTimeout(() => void find(next), SEARCH_DELAY_MS);
  }

  function pick(choice: PbiChoice) {
    cancelSearch();
    setChosen(choice);
    setText("");
    setIsOpen(false);
  }

  function clear() {
    setChosen(null);
    setIsOpen(false);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      setIsOpen(false);
    }

    if (event.key === "Enter") {
      pickActive(event);
    }

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      moveActive(event);
    }
  }

  // Enter picks the highlighted choice instead of submitting; with none highlighted it closes the list and submits as usual.
  function pickActive(event: KeyboardEvent<HTMLInputElement>) {
    if (!isOpen) {
      return;
    }

    setIsOpen(false);

    if (choices[active]) {
      event.preventDefault();
      pick(choices[active]);
    }
  }

  function moveActive(event: KeyboardEvent<HTMLInputElement>) {
    event.preventDefault();
    setActive(stepActiveChoice(event.key, active, choices.length));
    setIsOpen(true);
  }

  return (
    <div className="panel new-pbi-side">
      <input type="hidden" name="parent" value={chosen?.id ?? typedId} />
      {chosen ? <ChosenParent choice={chosen} onClear={clear} /> : (
        <Field label="Parent" hint="optional; a PBI at any depth" problem={mustPick ? "Pick a PBI from the list." : undefined}>
          <span className="parent-search">
            <input role="combobox" aria-expanded={isOpen} aria-controls={LIST_ID} aria-autocomplete="list" aria-activedescendant={choices[active] ? optionId(choices[active]) : undefined} autoComplete="off" value={text} placeholder="Search by title or id" onChange={(event) => onText(event.target.value)} onFocus={() => void find(text)} onBlur={() => setIsOpen(false)} onKeyDown={onKeyDown} />
            {isOpen && <Choices choices={choices} active={active} hasFailed={hasFailed} onPick={pick} />}
          </span>
        </Field>
      )}
    </div>
  );
}

function optionId(choice: PbiChoice): string {
  return `parent-choice-${choice.id}`;
}

function ChosenParent({ choice, onClear }: { choice: PbiChoice; onClear: () => void }) {
  return (
    <>
      <span className="field-label">Parent</span>
      <span className="chip-field-chip">
        <span>#{choice.id} {choice.title}</span>
        <button type="button" className="chip-field-remove" aria-label="Clear the parent" onClick={onClear}>×</button>
      </span>
    </>
  );
}

function Choices({ choices, active, hasFailed, onPick }: { choices: PbiChoice[]; active: number; hasFailed: boolean; onPick: (choice: PbiChoice) => void }) {
  return (
    <span id={LIST_ID} role="listbox" className="dropdown-menu align-left parent-choices">
      {choices.length === 0 && <span className="menu-item" role="status">{hasFailed ? "Search failed" : "No PBI matches"}</span>}
      {choices.map((choice, index) => (
        <span key={choice.id} id={optionId(choice)} role="option" aria-selected={index === active} className={`menu-item${index === active ? " current" : ""}`} onMouseDown={(event) => { event.preventDefault(); onPick(choice); }}>
          <span className="menu-text">{choice.title}<small>#{choice.id}</small></span>
        </span>
      ))}
    </span>
  );
}
