"use client";

import { useActionState, useTransition } from "react";
import { KeptForm, ResultLine } from "@powerloom/ui";
import type { ActionResult } from "@powerloom/ui";
import type { GoogleDriveValues } from "@/models/GoogleDriveValues";
import { addDriveFolderAction, removeDriveFolderAction } from "./googleDriveActions";

// The folders agents may read: each checked with the signed-in account when added, everything below it included.
export function GoogleDriveFolders({ values }: { values: GoogleDriveValues }) {
  const [result, addAction, isAdding] = useActionState<ActionResult | null, FormData>(addDriveFolderAction, null);
  const [isPending, startTransition] = useTransition();

  return (
    <div className="settings-body">
      {values.folders.length === 0 ? <p className="hint">No folders yet: agents read nothing until one is added.</p> : values.folders.map((folder) => (
        <div key={folder.id} className="resource-row folder-row">
          <span className="resource-name-text">{folder.name}</span>
          <span className="resource-target">{folder.id}</span>
          <span className="resource-actions"><button type="button" className="danger small" disabled={isPending} onClick={() => startTransition(async () => void (await removeDriveFolderAction(folder.id)))}>Remove</button></span>
        </div>
      ))}
      {values.account && (
        <KeptForm action={addAction} clearOn={result} className="actions add-folder">
          <input name="folder" required placeholder="Folder link, e.g. https://drive.google.com/drive/folders/…" aria-label="Drive folder" />
          <button type="submit" className="secondary" disabled={isAdding}>{isAdding ? "Checking…" : "Add folder"}</button>
          <ResultLine result={result} />
        </KeptForm>
      )}
    </div>
  );
}
