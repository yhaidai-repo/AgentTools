"use client";

import { defaultRepoChoice } from "@powerloom/core/src/forms/defaultRepoChoice";
import { BUG_TYPE } from "@powerloom/core/src/pbiTypes";
import Link from "next/link";
import { useActionState, useRef, useState, type FormEvent } from "react";
import { FileInput } from "../components/FileInput";
import type { FormOutcome } from "../models/FormOutcome";
import type { PbiFormProps } from "../models/PbiFormProps";
import { BugTextFields } from "./BugTextFields";
import { outcomeOf } from "./keptFiles";
import { KindPanel } from "./KindPanel";
import { ParentPanel } from "./ParentPanel";
import { PbiTextFields } from "./PbiTextFields";
import { PriorityPills } from "./PriorityPills";
import { RepoPanel } from "./RepoPanel";

// Two columns (user decision 2026-10-18): what the work item says on the left; what it is, its parent, which repos
// research and planning clone, and its documents on the right; Create in a bar that stays on screen. A bug says its repro
// steps and results where a PBI says its description and acceptance criteria (user decision 2026-11-29). The fields keep
// what you typed when creating fails (React clears a form's own fields after its action; the files go back into the
// input), and an empty title is told inline.
export function PbiForm({ action: createPbi, accept, cancelHref, vault, repos, settingsHref, hasAdo = false, searchParent, kind, onKind, text, onText, bug, onBug }: PbiFormProps) {
  const [outcome, action, isSaving] = useActionState<FormOutcome | null, FormData>(createAndKeepFiles, null);
  const result = outcome?.result ?? null;
  const [criteria, setCriteria] = useState("");
  const [priority, setPriority] = useState(2);
  const [chosenRepos, setChosenRepos] = useState<string[]>(defaultRepoChoice(repos));
  const [wasSentUntitled, setWasSentUntitled] = useState(false);
  const titleInput = useRef<HTMLInputElement>(null);
  const noun = kind === BUG_TYPE ? "bug" : "PBI";
  const isTitleMissing = wasSentUntitled && text.title.trim() === "";

  async function createAndKeepFiles(previous: FormOutcome | null, data: FormData) {
    return outcomeOf(await createPbi(previous?.result ?? null, data), data, "files");
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    if (text.title.trim() !== "") {
      return;
    }

    event.preventDefault();
    setWasSentUntitled(true);
    titleInput.current?.focus();
  }

  function onTitle(title: string) {
    onText({ ...text, title });
    setWasSentUntitled(false);
  }

  function onDescription(description: string) {
    onText({ ...text, description });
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
            <input ref={titleInput} name="title" className="title-input" maxLength={255} value={text.title} onChange={(event) => onTitle(event.target.value)} placeholder="What should change, in one line" aria-invalid={isTitleMissing} />
            {isTitleMissing && <span className="field-problem">Give the {noun} a title.</span>}
          </label>
          {kind === BUG_TYPE
            ? <BugTextFields bug={bug} onBug={onBug} />
            : <PbiTextFields description={text.description} onDescription={onDescription} criteria={criteria} onCriteria={setCriteria} />}
        </div>
        <div className="new-pbi-aside">
          <KindPanel kind={kind} onKind={onKind}>
            <input type="hidden" name="type" value={kind} />
            <PriorityPills priority={priority} onPriority={setPriority} />
          </KindPanel>
          <ParentPanel search={searchParent} />
          <RepoPanel repos={repos} chosen={chosenRepos} onToggle={toggleRepo} settingsHref={settingsHref} isPreselected={defaultRepoChoice(repos).length > 0} />
          <div className="panel new-pbi-side">
            <span className="field-label">Attachments <small>documents useful for the {noun}</small></span>
            <FileInput name="files" accept={accept} restore={outcome?.restore} />
          </div>
        </div>
      </div>
      <div className="form-footer">
        <span className="form-footer-note">{result && !result.ok ? <span className="text-error">{result.message}</span> : <>Creates a PowerLoom {noun} in <b>{vault}</b>{hasAdo && " · no Azure DevOps item"}</>}</span>
        <Link className="button secondary" href={cancelHref}>Cancel</Link>
        <button type="submit" disabled={isSaving}>{isSaving ? "Creating…" : `Create ${noun}`}</button>
      </div>
    </form>
  );
}
