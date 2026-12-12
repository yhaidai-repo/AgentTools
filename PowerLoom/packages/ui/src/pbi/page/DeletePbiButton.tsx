"use client";

import { useState, useTransition } from "react";
import { adoUnchangedNote } from "../../lib/adoUnchangedNote";
import { confirmDialog, noticeDialog } from "../../lib/confirmDialog";
import type { PbiPageActions } from "../../models/PbiPageActions";

interface DeletePbiButtonProps {
  adoId: number;
  hasAdo: boolean;
  deletePbi: PbiPageActions["deletePbi"];
  inMenu?: boolean;
}

// Asks first: the PBI and everything PowerLoom made for it go, and sync won't bring it back (ADO stays untouched).
// In the header's ⋯ menu it is a rose menu entry, and a refusal shows as an alert (the menu closes on the click).
export function DeletePbiButton({ adoId, hasAdo, deletePbi, inMenu = false }: DeletePbiButtonProps) {
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  async function onDelete() {
    const isConfirmed = await confirmDialog({ title: `Delete PBI-${adoId} from PowerLoom?`, message: `Its child items, tasks, questions, runs, attachments, repos and notes are removed${hasAdo ? ", and sync won't import it again (Sync PBI brings it back)" : ""}.${adoUnchangedNote(hasAdo)}`, confirmLabel: "Delete PBI", isDanger: true });

    if (!isConfirmed) {
      return;
    }

    startTransition(async () => {
      const result = await deletePbi(adoId);

      setMessage(result.ok ? null : result.message);

      if (inMenu && !result.ok) {
        void noticeDialog(result.message);
      }
    });
  }

  if (inMenu) {
    return <button type="button" className="menu-item danger-item" role="menuitem" onClick={onDelete} disabled={isPending}>Delete from PowerLoom…</button>;
  }

  return (
    <span className="actions">
      <button type="button" className="secondary" onClick={onDelete} disabled={isPending}>{isPending ? "Deleting…" : "Delete from PowerLoom"}</button>
      {message && <span className="result-error">{message}</span>}
    </span>
  );
}
