import type { PbiChoice } from "@powerloom/core/src/models/PbiChoice";
import { parsePbiReference } from "@powerloom/core/src/pbiAdmin";
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { Field } from "../components/Field";
import { searchDelayFor } from "../lib/pbiSearchTiming";
import { stepActiveChoice } from "../lib/stepActiveChoice";
import type { PbiPickerProps } from "../models/PbiPickerProps";

// A PBI of the vault, picked rather than typed: type a title fragment or an id, pick one from the list (arrows and Enter pick,
// Esc closes); the chosen one shows as id and title, with × to clear it. The form posts its id under `name`; an id typed (123 or #123)
// or an Azure DevOps link pasted (…/_workitems/edit/123) and not picked posts as the id too (the server checks it); any other typed
// text posts nothing, says to pick from the list, and Enter does not submit the form while it stands.
export function PbiPicker({ search, name, label, hint, initial = "", initialTitle = "", onChange }: PbiPickerProps) {
  const [chosen, setChosen] = useState<PbiChoice | null>(initialChoice(initial, initialTitle));
  const [text, setText] = useState(typedIdOf(initial) === "" ? initial : "");
  const [answer, setAnswer] = useState<{ text: string; choices: PbiChoice[] }>({ text: "", choices: [] });
  const [active, setActive] = useState(-1);
  const [isOpen, setIsOpen] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);
  const request = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const listId = `${name}-choices`;
  const typedId = typedIdOf(text);
  const mustPick = text.trim() !== "" && typedId === "";
  // The list answers the text it was searched for: while the next search is on its way, the old list isn't shown under new text.
  const isAnswered = answer.text === text;
  const choices = isAnswered ? answer.choices : [];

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
    setAnswer({ text: next, choices: found ?? [] });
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
    onChange?.(typedIdOf(next));
    scheduleSearch(next);
  }

  // A link still being typed lists nothing: only the final text is searched.
  function scheduleSearch(next: string) {
    const delay = searchDelayFor(next);

    if (delay === null) {
      setIsOpen(false);

      return;
    }

    timer.current = setTimeout(() => void find(next), delay);
  }

  function onFocus() {
    if (searchDelayFor(text) !== null) {
      void find(text);
    }
  }

  function pick(choice: PbiChoice) {
    cancelSearch();
    setChosen(choice);
    setText("");
    setIsOpen(false);
    onChange?.(String(choice.id));
  }

  function clear() {
    setChosen(null);
    setIsOpen(false);
    onChange?.("");
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      setIsOpen(false);
    }

    if (event.key === "Enter") {
      onEnter(event);
    }

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      moveActive(event);
    }
  }

  // Enter picks the highlighted choice instead of submitting. With none highlighted it closes the list and submits as usual,
  // unless the typed text names no PBI: it would be dropped silently, so the form waits until a PBI is picked or the text is cleared.
  function onEnter(event: KeyboardEvent<HTMLInputElement>) {
    const highlighted = isOpen ? choices[active] : undefined;

    setIsOpen(false);

    if (highlighted) {
      event.preventDefault();
      pick(highlighted);

      return;
    }

    if (mustPick) {
      event.preventDefault();
    }
  }

  function moveActive(event: KeyboardEvent<HTMLInputElement>) {
    event.preventDefault();
    setActive(stepActiveChoice(event.key, active, choices.length));
    setIsOpen(true);
  }

  return (
    <>
      <input type="hidden" name={name} value={chosen?.id ?? typedId} />
      {chosen ? <ChosenPbi label={label} choice={chosen} onClear={clear} /> : (
        <Field label={label} hint={hint} problem={mustPick ? "Pick a PBI from the list." : undefined}>
          <span className="parent-search">
            <input role="combobox" aria-expanded={isOpen} aria-controls={listId} aria-autocomplete="list" aria-activedescendant={choices[active] ? optionId(name, choices[active]) : undefined} autoComplete="off" value={text} placeholder="Search by title or id" onChange={(event) => onText(event.target.value)} onFocus={onFocus} onBlur={() => setIsOpen(false)} onKeyDown={onKeyDown} />
            {isOpen && isAnswered && <Choices listId={listId} name={name} choices={choices} active={active} hasFailed={hasFailed} onPick={pick} />}
          </span>
        </Field>
      )}
    </>
  );
}

function initialChoice(initial: string, title: string): PbiChoice | null {
  const id = parsePbiReference(initial);

  return id === null ? null : { id, title };
}

function typedIdOf(text: string): string {
  return String(parsePbiReference(text) ?? "");
}

function optionId(name: string, choice: PbiChoice): string {
  return `${name}-choice-${choice.id}`;
}

function ChosenPbi({ label, choice, onClear }: { label: string; choice: PbiChoice; onClear: () => void }) {
  return (
    <>
      <span className="field-label">{label}</span>
      <span className="chip-field-chip">
        <span>#{choice.id} {choice.title}</span>
        <button type="button" className="chip-field-remove" aria-label={`Clear the ${label.toLowerCase()}`} onClick={onClear}>×</button>
      </span>
    </>
  );
}

// A mouse press would blur the input and close the list before the pick; it is kept off the input.
function keepFocusAndPick(event: MouseEvent, choice: PbiChoice, onPick: (choice: PbiChoice) => void): void {
  event.preventDefault();
  onPick(choice);
}

function Choices({ listId, name, choices, active, hasFailed, onPick }: { listId: string; name: string; choices: PbiChoice[]; active: number; hasFailed: boolean; onPick: (choice: PbiChoice) => void }) {
  return (
    <span id={listId} role="listbox" className="dropdown-menu align-left parent-choices">
      {choices.length === 0 && <span className="menu-item" role="status">{hasFailed ? "Search failed" : "No PBI matches"}</span>}
      {choices.map((choice, index) => (
        <span key={choice.id} id={optionId(name, choice)} role="option" aria-selected={index === active} className={`menu-item${index === active ? " current" : ""}`} onMouseDown={(event) => keepFocusAndPick(event, choice, onPick)}>
          <span className="menu-text">{choice.title}<small>#{choice.id}</small></span>
        </span>
      ))}
    </span>
  );
}
