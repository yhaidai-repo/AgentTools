"use client";

import { startTransition, useActionState, useEffect, useRef, useState, type DragEvent, type FormEvent } from "react";
import { ResultLine } from "@/components/ResultLine";
import { SwitchField } from "@/components/SwitchField";
import type { ActionResult } from "@/models/ActionResult";
import { uploadSkillFiles } from "./actions";
import type { SkillUploadEntry } from "./models/SkillUploadEntry";
import { droppedEntries, pickedEntries, uploadProblem } from "./uploadEntries";
import { encodeUploadPath } from "./uploadPaths";

const LISTED_PATHS = 8;
// React has no typed prop for the attribute that makes a picker choose a folder.
const FOLDER_PICKER = { webkitdirectory: "" };

// A .zip, a skill's folder or its files, picked or dropped, into the user's upload folder.
export function SkillUploadForm() {
  const [result, action, isUploading] = useActionState<ActionResult | null, FormData>(uploadSkillFiles, null);
  const [entries, setEntries] = useState<SkillUploadEntry[]>([]);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    if (result?.ok) {
      setEntries([]);
    }
  }, [result]);

  function choose(chosen: SkillUploadEntry[]) {
    setEntries(chosen);
    setProblem(null);
  }

  function drop(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    droppedEntries(event.dataTransfer).then(choose, () => setProblem("The dropped files couldn't be read."));
  }

  function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const found = uploadProblem(entries);

    setProblem(found);

    if (!found) {
      send(new FormData(event.currentTarget));
    }
  }

  function send(form: FormData) {
    entries.forEach((entry) => form.append("files", entry.file, encodeUploadPath(entry.path)));
    startTransition(() => action(form));
  }

  return (
    <form className="card add-skill-form" onSubmit={upload}>
      <div className="skill-drop" onDragOver={(event) => event.preventDefault()} onDrop={drop}>
        <PickButton label="Choose a .zip or files" onPick={choose} />
        <PickButton label="Choose a folder" isFolder onPick={choose} />
        <span className="muted">or drop them here</span>
      </div>
      <ChosenFiles entries={entries} />
      <SwitchField name="replace" label="Replace" hint="Overwrite a skill of the same name in your upload folder; the old one goes to the trash." defaultChecked={false} />
      <div className="actions">
        <button type="submit" disabled={isUploading || entries.length === 0}>{isUploading ? "Uploading…" : "Upload"}</button>
        {problem ? <span className="result-error">{problem}</span> : <ResultLine result={result} />}
      </div>
    </form>
  );
}

// A button over a hidden file input; the input is cleared after each pick, so the same choice can be made again.
function PickButton({ label, isFolder = false, onPick }: { label: string; isFolder?: boolean; onPick: (entries: SkillUploadEntry[]) => void }) {
  const input = useRef<HTMLInputElement>(null);

  function pick(picker: HTMLInputElement) {
    onPick(pickedEntries(picker.files));
    picker.value = "";
  }

  return (
    <>
      <input ref={input} type="file" multiple hidden {...(isFolder ? FOLDER_PICKER : {})} onChange={(event) => pick(event.currentTarget)} />
      <button type="button" className="secondary" onClick={() => input.current?.click()}>{label}</button>
    </>
  );
}

function ChosenFiles({ entries }: { entries: SkillUploadEntry[] }) {
  if (entries.length === 0) {
    return null;
  }

  const more = entries.length - LISTED_PATHS;

  return (
    <ul className="chosen-files">
      {entries.slice(0, LISTED_PATHS).map((entry) => <li key={entry.path}><code>{entry.path}</code></li>)}
      {more > 0 && <li className="muted">and {more} more</li>}
    </ul>
  );
}
