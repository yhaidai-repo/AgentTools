"use client";

import { useState, useTransition } from "react";
import { confirmInBrowser, noticeInBrowser } from "../lib/browserDialogs";
import type { ActionResult } from "../models/ActionResult";
import type { ConfirmFn } from "../models/ConfirmFn";

interface DeleteItemButtonProps {
  adoId: number | null;
  itemId: string;
  /** The app's server action that deletes the item (and leaves its page). */
  remove: (adoId: number | null, itemId: string) => Promise<ActionResult>;
  /** The app's own confirm window; the browser's when the app has none. */
  confirm?: ConfirmFn;
  /** Shows a refusal from the menu; the browser's alert when the app has no window of its own. */
  notice?: (message: string) => Promise<void>;
  inMenu?: boolean;
}

// Asks first: a deleted item disappears from the pages and the Vault, and agents won't create it again. In the header's
// ⋯ menu it is a rose menu entry, and a refusal shows as an alert (the menu closes on the click).
export function DeleteItemButton({ adoId, itemId, remove, confirm = confirmInBrowser, notice = noticeInBrowser, inMenu = false }: DeleteItemButtonProps) {
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  async function onDelete() {
    const isConfirmed = await confirm({ title: `Delete ${itemId}?`, message: "It disappears from PowerLoom and the Vault, and agents won't create it again.", confirmLabel: "Delete", isDanger: true });

    if (!isConfirmed) {
      return;
    }

    startTransition(async () => {
      const result = await remove(adoId, itemId);

      setMessage(result.ok ? null : result.message);

      if (inMenu && !result.ok) {
        void notice(result.message);
      }
    });
  }

  if (inMenu) {
    return <button type="button" className="menu-item danger-item" role="menuitem" onClick={onDelete} disabled={isPending}>Delete…</button>;
  }

  return (
    <span className="actions">
      <button type="button" className="secondary" onClick={onDelete} disabled={isPending}>{isPending ? "Deleting…" : "Delete"}</button>
      {message && <span className="result-error">{message}</span>}
    </span>
  );
}
