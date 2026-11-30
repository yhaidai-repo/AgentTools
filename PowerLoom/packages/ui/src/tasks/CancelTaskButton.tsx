"use client";

import { useTransition } from "react";
import type { ActionResult } from "../models/ActionResult";
import type { ConfirmFn } from "../models/ConfirmFn";
import { confirmDialog, noticeDialog } from "../lib/confirmDialog";

interface CancelTaskButtonProps {
  adoId: number | null;
  itemId: string;
  /** The app's server action that cancels the task. */
  cancel: (adoId: number | null, itemId: string) => Promise<ActionResult>;
  /** PowerLoom's confirm window by default. */
  confirm?: ConfirmFn;
  /** Shows a refusal in PowerLoom's own notice window by default. */
  notice?: (message: string) => Promise<void>;
}

// Asks first: a cancelled agent task is over, no agent takes it again (Continue opens a blocked one instead). An entry of
// the header's ⋯ menu, so a refusal shows as a notice (the menu closes on the click).
export function CancelTaskButton({ adoId, itemId, cancel, confirm = confirmDialog, notice = noticeDialog }: CancelTaskButtonProps) {
  const [isPending, startTransition] = useTransition();

  async function onCancel() {
    const isConfirmed = await confirm({ title: `Cancel ${itemId}?`, message: "No agent will take it again.", confirmLabel: "Cancel task", cancelLabel: "Keep", isDanger: true });

    if (!isConfirmed) {
      return;
    }

    startTransition(async () => {
      const result = await cancel(adoId, itemId);

      if (!result.ok) {
        void notice(result.message);
      }
    });
  }

  return <button type="button" className="menu-item" role="menuitem" onClick={onCancel} disabled={isPending}>Cancel task…</button>;
}
