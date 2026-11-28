"use client";

import Link from "next/link";
import { useActionState, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Field } from "../components/Field";
import { FileInput } from "../components/FileInput";
import type { ActionResult } from "../models/ActionResult";
import type { FormAction } from "../models/FormAction";
import type { FormOutcome } from "../models/FormOutcome";
import { outcomeOf } from "./keptFiles";

const TYPES = [
  { value: "Product Backlog Item", label: "PBI", tag: "pbi" },
  { value: "Bug", label: "Bug", tag: "bug" },
  { value: "Task", label: "Task", tag: "task" },
];
const PRIORITIES = [1, 2, 3, 4, 5];

interface NewPbiFormProps {
  /** The app's action that creates the PBI; the page it redirects to opens on it. */
  action: FormAction;
  accept: string;
  cancelHref: string;
  /** What the bar says before a refusal does. */
  note: ReactNode;
  /** Management's extras: the type and priority pills and the repositories research and design clone. Left out, the PBI is a plain one of priority 2. */
  repos?: string[];
  /** A parent PBI, of any depth, the new one is filed under (Flow's New item). */
  withParent?: boolean;
}

// Two columns (user decision 2026-10-18): what the PBI says on the left; what it is, which repos research and design
// clone, and its documents on the right; Create in a bar that stays on screen. The fields keep what you typed when
// creating fails (React clears a form's own fields after its action; the files go back into the input), and an empty title is told inline. Shared by
// Management's New PBI page and Flow's New item.
export function NewPbiForm({ action: createPbi, accept, cancelHref, note, repos, withParent = false }: NewPbiFormProps) {
  const [outcome, action, isSaving] = useActionState<FormOutcome | null, FormData>(createAndKeepFiles, null);
  const result = outcome?.result ?? null;
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [criteria, setCriteria] = useState("");
  const [parent, setParent] = useState("");
  const [type, setType] = useState(TYPES[0].value);
  const [priority, setPriority] = useState(2);
  const [chosenRepos, setChosenRepos] = useState<string[]>([]);
  const [titleProblem, setTitleProblem] = useState<string | null>(null);
  const titleInput = useRef<HTMLInputElement>(null);

  async function createAndKeepFiles(previous: FormOutcome | null, data: FormData) {
    return outcomeOf(await createPbi(previous?.result ?? null, data), data, "files");
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    if (title.trim() !== "") {
      return;
    }

    event.preventDefault();
    setTitleProblem("Give the PBI a title.");
    titleInput.current?.focus();
  }

  function onTitle(value: string) {
    setTitle(value);
    setTitleProblem(null);
  }

  function toggleRepo(name: string) {
    setChosenRepos(chosenRepos.includes(name) ? chosenRepos.filter((repo) => repo !== name) : [...chosenRepos, name]);
  }

  return (
    <form action={action} onSubmit={onSubmit} noValidate className="new-pbi">
      <div className="new-pbi-columns">
        <div className="panel new-pbi-main">
          <label className="field">
            Title
            <input ref={titleInput} name="title" className="title-input" maxLength={255} value={title} onChange={(event) => onTitle(event.target.value)} placeholder="What should change, in one line" aria-invalid={titleProblem !== null} />
            {titleProblem && <span className="field-problem">{titleProblem}</span>}
          </label>
          <label className="field">
            <span>Description <small>Markdown</small></span>
            <textarea name="descriptionMd" rows={9} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What happens now, what should happen, who reported it" />
          </label>
          <label className="field">
            <span>Acceptance criteria <small>Markdown</small></span>
            <textarea name="acceptanceCriteriaMd" rows={6} value={criteria} onChange={(event) => setCriteria(event.target.value)} placeholder="- When … then …" />
          </label>
        </div>
        <div className="new-pbi-aside">
          {withParent && <ParentPanel value={parent} onChange={setParent} />}
          {repos && <KindPanel type={type} onType={setType} priority={priority} onPriority={setPriority} />}
          {repos && <RepoPanel repos={repos} chosen={chosenRepos} onToggle={toggleRepo} />}
          <div className="panel new-pbi-side">
            <span className="field-label">Attachments <small>documents useful for the PBI</small></span>
            <FileInput name="files" accept={accept} restore={outcome?.restore} />
          </div>
        </div>
      </div>
      <div className="form-footer">
        <span className="form-footer-note">{result && !result.ok ? <span className="text-error">{result.message}</span> : note}</span>
        <Link className="button secondary" href={cancelHref}>Cancel</Link>
        <button type="submit" disabled={isSaving}>{isSaving ? "Creating…" : "Create PBI"}</button>
      </div>
    </form>
  );
}

function ParentPanel({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <div className="panel new-pbi-side">
      <Field label="Parent" hint="optional; a PBI at any depth"><input name="parent" inputMode="numeric" placeholder="PBI id, e.g. 102" value={value} onChange={(event) => onChange(event.target.value)} /></Field>
    </div>
  );
}

interface KindPanelProps {
  type: string;
  onType: (type: string) => void;
  priority: number;
  onPriority: (priority: number) => void;
}

function KindPanel({ type, onType, priority, onPriority }: KindPanelProps) {
  return (
    <div className="panel new-pbi-side">
      <span className="field-label">Type</span>
      <input type="hidden" name="type" value={type} />
      <div className="pill-switch">
        {TYPES.map((choice) => <button key={choice.value} type="button" className={choice.value === type ? `on ${choice.tag}` : undefined} onClick={() => onType(choice.value)}>{choice.label}</button>)}
      </div>
      <span className="field-label">Priority <small>1 = highest</small></span>
      <input type="hidden" name="priority" value={priority} />
      <div className="pill-switch mono">
        {PRIORITIES.map((choice) => <button key={choice} type="button" className={choice === priority ? "on" : undefined} onClick={() => onPriority(choice)}>{choice}</button>)}
      </div>
    </div>
  );
}

interface RepoPanelProps {
  repos: string[];
  chosen: string[];
  onToggle: (name: string) => void;
}

function RepoPanel({ repos, chosen, onToggle }: RepoPanelProps) {
  return (
    <div className="panel new-pbi-side">
      <span className="field-label">Repositories <small>what research and planning clone</small></span>
      {repos.length === 0 && <p className="hint">None enabled: turn them on in <a href="/settings">Settings → Repositories</a>.</p>}
      <div className="repo-chips">
        {repos.map((name) => <RepoChip key={name} name={name} chosen={chosen.includes(name)} onToggle={onToggle} />)}
      </div>
      {chosen.map((name) => <input key={name} type="hidden" name="repo" value={name} />)}
    </div>
  );
}

function RepoChip({ name, chosen, onToggle }: { name: string; chosen: boolean; onToggle: (name: string) => void }) {
  return <button type="button" className={chosen ? "repo-chip on" : "repo-chip"} aria-pressed={chosen} onClick={() => onToggle(name)}>{name}</button>;
}
