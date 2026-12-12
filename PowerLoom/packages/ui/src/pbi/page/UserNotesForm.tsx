"use client";

import { useActionState } from "react";
import { EditorConflictNotice } from "../../components/EditorConflictNotice";
import { KeptForm } from "../../components/KeptForm";
import { useVersionedEditor } from "../../lib/useVersionedEditor";
import type { ActionResult } from "../../models/ActionResult";
import type { FormAction } from "../../models/FormAction";

// `loaded` is the text this page showed: the save is refused when the vault holds something else since (an Obsidian
// edit), so nothing unseen is overwritten. A saved page reloads, and the new text becomes the loaded one.
export function UserNotesForm({ adoId, text, action }: { adoId: number; text: string; action: FormAction }) {
  const [result, dispatch, isPending] = useActionState<ActionResult | null, FormData>(action, null);
  const editor = useVersionedEditor(String(adoId), text, text);

  return (
    <KeptForm action={dispatch} className="answer-form">
      <input type="hidden" name="adoId" value={adoId} />
      <input type="hidden" name="loaded" value={editor.baseline} />
      <textarea name="text" rows={Math.min(40, Math.max(10, editor.text.split("\n").length + 2))} value={editor.text} onChange={event => editor.edit(event.target.value)} aria-label="My notes" />
      <EditorConflictNotice conflict={editor.conflict} loadLatest={editor.loadLatest} />
      <div className="actions">
        <button type="submit" disabled={isPending}>{isPending ? "Saving…" : "Save notes"}</button>
        {result && <span className={result.ok ? "result-ok" : "result-error"}>{result.message}</span>}
      </div>
    </KeptForm>
  );
}
