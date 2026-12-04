"use client";

import type { RepoRow } from "@powerloom/core";
import { KeptForm, ResultLine } from "@powerloom/ui";
import type { ActionResult } from "@powerloom/ui";
import { useActionState } from "react";
import { saveTestCasesFolderServerAction } from "./repoFolderActions";

// The name a repo's test cases are kept under in the vault (`test-cases/<name>/`), folded under the row; the summary shows it.
// Empty: the repo's own name. Set it before the first case is saved, so a repo's name can change without moving its notes.
export function TestCasesFolderForm({ repo }: { repo: RepoRow }) {
  const [result, action, isSaving] = useActionState<ActionResult | null, FormData>(saveTestCasesFolderServerAction, null);

  return (
    <details className="resource-commands">
      <summary title="The vault folder of this repo's test cases">Test cases folder: {repo.testCasesFolder ?? repo.name}</summary>
      <KeptForm action={action}>
        <input type="hidden" name="id" value={repo.id} />
        <div className="field-grid">
          <label className="field"><span>Folder</span><input name="folder" defaultValue={repo.testCasesFolder ?? ""} placeholder={repo.name} aria-label={`${repo.name} test cases folder`} /></label>
        </div>
        <div className="actions">
          <button type="submit" className="secondary small" disabled={isSaving}>{isSaving ? "Saving…" : "Save folder"}</button>
          <ResultLine result={result} />
        </div>
      </KeptForm>
    </details>
  );
}
